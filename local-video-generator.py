import os
os.environ['VIDEO_AI_PROVIDER']='ollama'
from app import app
if __name__=='__main__':
    app.run(host='127.0.0.1',port=8766,threaded=True)
