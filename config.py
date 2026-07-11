import os
from dotenv import load_dotenv

load_dotenv()

class Config:
    SECRET_KEY = os.environ.get('SECRET_KEY') or 'dragon-english-secret-key-2024'
    # 默认使用 SQLite（路径相对于 Flask 的 instance 目录）；如需切换到 MySQL，
    # 设置环境变量 DATABASE_URL 即可，例如：
    #   DATABASE_URL=mysql+pymysql://user:pass@host:3306/dragon_english?charset=utf8mb4
    SQLALCHEMY_DATABASE_URI = os.environ.get('DATABASE_URL') or \
        'sqlite:///dragon_english.db'
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    VOCABULARY_FILE = os.environ.get('VOCABULARY_FILE') or 'vocabulary.json'
    PAGE_SIZE = 100
