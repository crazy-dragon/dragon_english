from datetime import datetime
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()

class Vocabulary(db.Model):
    __tablename__ = 't_vocabulary'
    
    id = db.Column(db.Integer, primary_key=True)
    word_order = db.Column(db.Integer, nullable=False)
    word = db.Column(db.String(100), nullable=False)
    phonetic_us = db.Column(db.String(100))
    paraphrase_en = db.Column(db.Text)
    paraphrase_zh = db.Column(db.Text)
    examples = db.Column(db.JSON)
    debug = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'word_order': self.word_order,
            'word': self.word,
            'phonetic_us': self.phonetic_us,
            'paraphrase_en': self.paraphrase_en,
            'paraphrase_zh': self.paraphrase_zh,
            'examples': self.examples or [],
            'debug': self.debug,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None
        }

class Progress(db.Model):
    __tablename__ = 't_progress'
    
    id = db.Column(db.Integer, primary_key=True)
    user_name = db.Column(db.String(50), nullable=False, default='default')
    word_id = db.Column(db.Integer, nullable=False)
    is_unknown = db.Column(db.Integer, default=0)
    current_order = db.Column(db.Integer, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        db.UniqueConstraint('user_name', 'word_id', name='uq_user_word'),
    )

    def to_dict(self):
        return {
            'id': self.id,
            'user_name': self.user_name,
            'word_id': self.word_id,
            'is_unknown': self.is_unknown,
            'current_order': self.current_order,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None
        }


class StudyRound(db.Model):
    __tablename__ = 't_study_round'
    
    id = db.Column(db.Integer, primary_key=True)
    user_name = db.Column(db.String(50), nullable=False, default='default')
    round_number = db.Column(db.Integer, nullable=False)
    end_time = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    marked_count = db.Column(db.Integer, nullable=False, default=0)

    __table_args__ = (
        db.UniqueConstraint('user_name', 'round_number', name='uq_user_round'),
    )

    def to_dict(self):
        return {
            'id': self.id,
            'round_number': self.round_number,
            'end_time': self.end_time.isoformat() if self.end_time else None,
            'marked_count': self.marked_count
        }


class LearningEvent(db.Model):
    """学习行为事件记录表"""
    __tablename__ = 't_learning_event'
    
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(50), nullable=False, default='alfred')
    word_id = db.Column(db.Integer, nullable=False)
    action = db.Column(db.String(20), nullable=False)  # audio_play/definition_view/word_mark/word_unmark/example_view
    created_at = db.Column(db.DateTime, default=datetime.utcnow, index=True)
    
    def to_dict(self):
        return {
            'id': self.id,
            'username': self.username,
            'word_id': self.word_id,
            'action': self.action,
            'created_at': self.created_at.isoformat() if self.created_at else None
        }