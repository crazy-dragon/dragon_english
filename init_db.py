import json
import os
from app import app
from models import db, Vocabulary, Progress
from config import Config

def import_vocabulary(file_path=None):
    if file_path is None:
        file_path = Config.VOCABULARY_FILE
    
    # 开源版本不随仓库提供完整词库，缺失时回退到示例文件 vocabulary.json.example
    if not os.path.exists(file_path):
        example_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'vocabulary.json.example')
        if os.path.exists(example_path):
            print(f"未找到 {file_path}，使用示例词库 {example_path} 作为种子数据。")
            file_path = example_path
    
    if not os.path.exists(file_path):
        print(f"Vocabulary file not found: {file_path}")
        print("\nPlease create a vocabulary.json file with the following format:")
        print(json.dumps([
            {
                "word_order": 1,
                "word": "example",
                "phonetic_us": "/ɪɡˈzæmpəl/",
                "paraphrase_en": "a thing characteristic of its kind",
                "paraphrase_zh": "例子；榜样",
                "examples": [
                    {"en": "This is an example sentence.", "zh": "这是一个例句。"}
                ]
            }
    ], indent=2))   
        return False
    
    with open(file_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    
    with app.app_context():
        Vocabulary.query.delete()
        Progress.query.delete()
        
        for item in data:
            vocab = Vocabulary(
                word_order=item.get('word_order', 0),
                word=item.get('word', ''),
                phonetic_us=item.get('phonetic_us', ''),
                paraphrase_en=item.get('paraphrase_en', ''),
                paraphrase_zh=item.get('paraphrase_zh', ''),
                examples=item.get('examples', []),
                debug=item.get('debug', False)
            )
            db.session.add(vocab)
        
        db.session.commit()
        print(f"Imported {len(data)} words successfully!")
        
        init_progress('default')
    
    return True

def init_progress(user_name='default'):
    existing = Progress.query.filter_by(user_name=user_name).first()
    if existing:
        print(f"Progress already initialized for user '{user_name}'.")
        return
    
    vocabularies = Vocabulary.query.order_by(Vocabulary.word_order).all()
    if not vocabularies:
        print("No vocabulary data found. Cannot initialize progress.")
        return
    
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

def init_database():
    with app.app_context():
        db.create_all()
        print("Database tables created successfully!")
        
        vocab_count = Vocabulary.query.count()
        if vocab_count == 0:
            print("\nNo vocabulary data found. Please provide vocabulary.json file.")
            import_vocabulary()
        else:
            print(f"Found {vocab_count} existing vocabulary records.")
        
        init_progress('default')

if __name__ == '__main__':
    import sys
    
    if len(sys.argv) > 1:
        command = sys.argv[1]
        if command == 'import':
            file_path = sys.argv[2] if len(sys.argv) > 2 else None
            import_vocabulary(file_path)
        elif command == 'init':
            init_database()
        else:
            print(f"Unknown command: {command}")
            print("Usage: python init_db.py [init|import [file_path]]")
    else:
        init_database()