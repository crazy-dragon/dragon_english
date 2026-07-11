import os
import json
import math
from datetime import datetime
from flask import Flask, request, jsonify, render_template
from models import db, Vocabulary, Progress, StudyRound, LearningEvent
from config import Config


def create_app():
    app = Flask(__name__, static_folder='static')
    app.config.from_object(Config)
    
    db.init_app(app)
    
    with app.app_context():
        db.create_all()
        init_progress_if_empty()
    
    return app

def init_progress_if_empty(user_name='default'):
    existing = Progress.query.filter_by(user_name=user_name).first()
    if existing:
        return
    
    vocabularies = Vocabulary.query.order_by(Vocabulary.word_order).all()
    for vocab in vocabularies:
        progress = Progress(
            user_name=user_name,
            word_id=vocab.id,
            is_unknown=0,
            current_order=vocab.word_order
        )
        db.session.add(progress)
    db.session.commit()
    print(f"Initialized progress for {len(vocabularies)} words.")

app = create_app()

@app.route('/')
def index():
    return render_template('index.html')


@app.route('/observability')
def observability():
    return render_template('observability.html')

@app.route('/v1/learn/debug', methods=['POST'])
def toggle_debug():
    data = request.get_json()
    word_id = data.get('word_id')
    
    if not word_id:
        return jsonify({'error': 'word_id is required'}), 400
    
    vocab = db.session.get(Vocabulary, word_id)
    if not vocab:
        return jsonify({'error': 'Vocabulary not found'}), 404
    
    vocab.debug = not vocab.debug
    db.session.commit()
    
    return jsonify({
        'success': True,
        'word_id': word_id,
        'debug': vocab.debug
    })

@app.route('/v1/learn/mark', methods=['POST'])
def mark_word():
    data = request.get_json()
    word_id = data.get('word_id')
    user_name = data.get('user', 'default')
    is_unknown = data.get('is_unknown')
    
    if not word_id:
        return jsonify({'error': 'word_id is required'}), 400
    
    vocab = db.session.get(Vocabulary, word_id)
    if not vocab:
        return jsonify({'error': 'Vocabulary not found'}), 404
    
    progress = Progress.query.filter_by(user_name=user_name, word_id=word_id).first()
    if not progress:
        return jsonify({'error': 'Progress not found'}), 404
    
    if is_unknown is None:
        progress.is_unknown = 1 if progress.is_unknown == 0 else 0
    else:
        progress.is_unknown = 1 if is_unknown else 0
    
    db.session.commit()
    
    return jsonify({
        'success': True,
        'word_id': word_id,
        'is_unknown': progress.is_unknown
    })

@app.route('/v1/learn/page')
def get_page():
    user_name = request.args.get('user', 'default')
    page = request.args.get('page', 1, type=int)
    page_size = request.args.get('page_size', Config.PAGE_SIZE, type=int)
    offset = (page - 1) * page_size
    
    progress_query = Progress.query.filter_by(user_name=user_name).order_by(Progress.current_order)
    total = progress_query.count()
    
    progress_list = progress_query.offset(offset).limit(page_size).all()
    
    words_data = []
    for progress in progress_list:
        vocab = db.session.get(Vocabulary, progress.word_id)
        if vocab:
            word_dict = vocab.to_dict()
            word_dict['is_unknown'] = progress.is_unknown
            word_dict['current_order'] = progress.current_order
            words_data.append(word_dict)
    
    total_pages = (total + page_size - 1) // page_size
    
    return jsonify({
        'words': words_data,
        'page': page,
        'page_size': page_size,
        'total': total,
        'total_pages': total_pages,
        'has_next': page < total_pages,
        'has_prev': page > 1
    })


@app.route('/v1/reorder', methods=['POST'])
def reorder_words():
    data = request.get_json() or {}
    user_name = data.get('user', 'default')
    
    progress_records = db.session.query(
        Progress.id,
        Progress.is_unknown,
        Vocabulary.word_order
    ).join(
        Vocabulary, Progress.word_id == Vocabulary.id
    ).filter(
        Progress.user_name == user_name
    ).order_by(
        Progress.is_unknown.desc(),
        Vocabulary.word_order.asc()
    ).all()
    
    for new_order, record in enumerate(progress_records, start=1):
        progress = db.session.get(Progress, record.id)
        progress.current_order = new_order
    
    unknown_count = db.session.query(db.func.count(Progress.id)).filter(
        Progress.user_name == user_name,
        Progress.is_unknown == 1
    ).scalar()
    
    max_round = db.session.query(db.func.max(StudyRound.round_number)).filter(
        StudyRound.user_name == user_name
    ).scalar() or 0
    
    round_record = StudyRound(
        user_name=user_name,
        round_number=max_round + 1,
        end_time=datetime.utcnow(),
        marked_count=unknown_count
    )
    db.session.add(round_record)
    
    db.session.commit()
    
    return jsonify({
        'success': True,
        'message': 'Words reordered successfully',
        'total_words': len(progress_records)
    })

@app.route('/v1/rounds')
def get_rounds():
    user_name = request.args.get('user', 'default')
    rounds = StudyRound.query.filter_by(user_name=user_name).order_by(StudyRound.round_number).all()
    return jsonify({'success': True, 'data': [r.to_dict() for r in rounds]})


@app.route('/v1/learn/info')
def get_info():
    user_name = request.args.get('user', 'default')
    
    total_words = Vocabulary.query.count()
    unknown_count = Progress.query.filter_by(user_name=user_name, is_unknown=1).count()
    known_count = Progress.query.filter_by(user_name=user_name, is_unknown=0).count()
    debug_count = Vocabulary.query.filter_by(debug=True).count()
    
    return jsonify({
        'total_words': total_words,
        'unknown_count': unknown_count,
        'known_count': known_count,
        'debug_count': debug_count
    })

@app.route('/v1/learn/page_status')
def get_page_status():
    user_name = request.args.get('user', 'default')
    page_size = 100
    
    unknown_count = Progress.query.filter_by(user_name=user_name, is_unknown=1).count()
    
    marked_pages_count = math.ceil(unknown_count / page_size) if unknown_count > 0 else 0
    
    return jsonify({
        'success': True,
        'marked_pages_count': marked_pages_count
    })

@app.route('/v1/stats')
def get_stats():
    user_name = request.args.get('user', 'default')
    
    results = db.session.query(
        Vocabulary.word_order,
        Progress.is_unknown
    ).join(
        Progress, Vocabulary.id == Progress.word_id
    ).filter(
        Progress.user_name == user_name
    ).all()
    
    data = [{
        'word_order': r.word_order,
        'is_unknown': r.is_unknown
    } for r in results]
    
    return jsonify({
        'success': True,
        'data': data
    })


# ==================== Observability API ====================

@app.route('/v1/observability/event', methods=['POST'])
def record_event():
    """记录学习行为事件"""
    data = request.get_json()
    username = data.get('username', 'alfred')
    word_id = data.get('word_id')
    action = data.get('action')
    
    if not word_id or not action:
        return jsonify({'error': 'word_id and action are required'}), 400
    
    valid_actions = ['audio_play', 'definition_view', 'word_mark', 'word_unmark', 'example_view']
    if action not in valid_actions:
        return jsonify({'error': f'Invalid action. Must be one of: {valid_actions}'}), 400
    
    event = LearningEvent(
        username=username,
        word_id=word_id,
        action=action
    )
    db.session.add(event)
    db.session.commit()
    
    return jsonify({
        'success': True,
        'event_id': event.id
    })


@app.route('/v1/observability/data')
def get_observability_data():
    """获取观测数据，支持多种视图"""
    from datetime import datetime, timedelta
    
    username = request.args.get('username', 'alfred')
    view = request.args.get('view', 'daily')
    date_str = request.args.get('date')
    
    # 解析日期
    if date_str:
        try:
            target_date = datetime.strptime(date_str, '%Y-%m-%d').date()
        except ValueError:
            return jsonify({'error': 'Invalid date format. Use YYYY-MM-DD'}), 400
    else:
        target_date = datetime.now().date()
    
    # 计算时间范围
    if view == 'daily':
        start_dt = datetime.combine(target_date, datetime.min.time())
        end_dt = start_dt + timedelta(days=1)
    elif view == 'weekly':
        # 周一到周日
        start_of_week = target_date - timedelta(days=target_date.weekday())
        start_dt = datetime.combine(start_of_week, datetime.min.time())
        end_dt = start_dt + timedelta(weeks=1)
    elif view == 'monthly':
        # 本月 1 号到下月 1 号
        start_of_month = target_date.replace(day=1)
        start_dt = datetime.combine(start_of_month, datetime.min.time())
        if target_date.month == 12:
            end_dt = datetime(target_date.year + 1, 1, 1)
        else:
            end_dt = datetime(target_date.year, target_date.month + 1, 1)
    elif view == 'heatmap':
        # 过去 365 天
        start_dt = datetime.combine(target_date - timedelta(days=364), datetime.min.time())
        end_dt = datetime.combine(target_date + timedelta(days=1), datetime.min.time())
    else:
        return jsonify({'error': 'Invalid view. Use: daily, weekly, monthly, heatmap'}), 400
    
    # 查询事件
    events = LearningEvent.query.filter(
        LearningEvent.username == username,
        LearningEvent.created_at >= start_dt,
        LearningEvent.created_at < end_dt
    ).order_by(LearningEvent.created_at).all()
    
    if view == 'heatmap':
        # 热力图数据：按日期和 action 分组
        from collections import defaultdict
        heatmap_data = defaultdict(lambda: defaultdict(int))
        for event in events:
            date_key = event.created_at.date().isoformat()
            heatmap_data[date_key][event.action] += 1
        
        # 转换为列表
        result = []
        for date_key in sorted(heatmap_data.keys()):
            result.append({
                'date': date_key,
                'actions': dict(heatmap_data[date_key])
            })
        
        return jsonify({
            'success': True,
            'view': view,
            'date_range': {
                'start': start_dt.date().isoformat(),
                'end': (end_dt - timedelta(days=1)).date().isoformat()
            },
            'data': result
        })
    elif view == 'daily':
        # 按 15 分钟聚合，只返回有数据的时段
        from collections import defaultdict
        bucket_stats = defaultdict(lambda: defaultdict(int))
        buckets_with_data = set()
        for event in events:
            minute = event.created_at.minute
            bucket_minute = (minute // 15) * 15
            bucket_key = f"{event.created_at.hour:02d}:{bucket_minute:02d}"
            bucket_stats[bucket_key][event.action] += 1
            buckets_with_data.add(bucket_key)
        
        result = []
        for bucket_key in sorted(bucket_stats.keys()):
            result.append({
                'time': bucket_key,
                'actions': dict(bucket_stats[bucket_key])
            })
        
        return jsonify({
            'success': True,
            'view': view,
            'date_range': {
                'start': start_dt.date().isoformat(),
                'end': (end_dt - timedelta(days=1)).date().isoformat()
            },
            'data': result
        })
    else:
        # 周/月视图：按日期和 action 分组统计
        from collections import defaultdict
        daily_stats = defaultdict(lambda: defaultdict(int))
        for event in events:
            date_key = event.created_at.date().isoformat()
            daily_stats[date_key][event.action] += 1
        
        # 转换为列表
        result = []
        for date_key in sorted(daily_stats.keys()):
            result.append({
                'date': date_key,
                'actions': dict(daily_stats[date_key])
            })
        
        return jsonify({
            'success': True,
            'view': view,
            'date_range': {
                'start': start_dt.date().isoformat(),
                'end': (end_dt - timedelta(days=1)).date().isoformat()
            },
            'data': result
        })


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=8080)