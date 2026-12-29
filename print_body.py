import json
with open('pr26.json') as f:
    print(json.load(f)['body'])
