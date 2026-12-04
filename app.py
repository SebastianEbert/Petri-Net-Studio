import argparse
import os
from flask import Flask, abort, jsonify, render_template, request, send_from_directory
from werkzeug.security import safe_join

app = Flask(__name__)

# Global variable to track the active mode
EDITOR_MODE = "default"
# Folder whose .pnml files are served at /models/<file> (open one with /?model=/models/<file>)
# and written back there by the editor's Save. Defaults to the working directory.
MODELS_DIR = os.getcwd()

@app.route('/')
def index():
    # Serve a different HTML file based on the launch flag
    if EDITOR_MODE == "dineros":
        return render_template('dineros.html')
    elif EDITOR_MODE == "swimlane":
        return render_template('swimlane.html')
    else:
        return render_template('index.html')

@app.route('/models/<path:name>')
def models(name):
    if not MODELS_DIR or not name.endswith('.pnml'):
        abort(404)
    return send_from_directory(MODELS_DIR, name)

@app.route('/models/<path:name>', methods=['PUT'])
def save_model(name):
    path = safe_join(MODELS_DIR, name) if MODELS_DIR else None
    if not path or not name.endswith('.pnml'):
        abort(400, 'only .pnml files inside the models folder')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(request.get_data())
    return '', 204

@app.route('/api/storage')
def storage():
    return jsonify(dir=MODELS_DIR)

if __name__ == '__main__':
    # Set up the argument parser
    parser = argparse.ArgumentParser(description="Petri Net Editor Server")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        '--dineros',
        action='store_true',
        help='Launch the Dineros configuration of the editor'
    )
    mode.add_argument(
        '--swimlane',
        action='store_true',
        help='Launch the swimlane editor (lanes and handovers, see docs/swimlane/spec.md)'
    )
    parser.add_argument(
        '--host',
        default='127.0.0.1',
        help='Address to listen on (default: 127.0.0.1; use 0.0.0.0 inside a container)'
    )
    parser.add_argument('--port', type=int, default=5000, help='Port to listen on (default: 5000)')
    parser.add_argument('--models', help='folder with .pnml files served at /models/<file> and saved into by the editor (default: current directory)')
    
    args = parser.parse_args()
    if args.models:
        MODELS_DIR = os.path.abspath(args.models)

    # Determine mode based on arguments
    if args.dineros:
        EDITOR_MODE = "dineros"
        print("Starting Petri Net Editor in DINEROS mode...")
    elif args.swimlane:
        EDITOR_MODE = "swimlane"
        print("Starting Petri Net Editor in SWIMLANE mode...")
    else:
        print("Starting Petri Net Editor in DEFAULT mode...")

    print(f"Open your browser to: http://localhost:{args.port}")
    app.run(debug=True, host=args.host, port=args.port)
