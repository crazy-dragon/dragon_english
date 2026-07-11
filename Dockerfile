FROM python:3.11-alpine
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py models.py config.py ./
COPY templates/ ./templates/
COPY static/ ./static/
EXPOSE 8080
CMD ["python", "app.py"]
