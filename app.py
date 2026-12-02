import argparse
import os
from flask import Flask, abort, render_template, send_from_directory

app = Flask(__name__)

# Global variable to track the active mode
EDITOR_MODE = "default"
# Folder whose .pnml files are served at /models/<file> (open one with /?model=/models/<file>)
MODELS_DIR = None

@app.route('/')
def index():
    # Serve a different HTML file based on the launch flag
    if EDITOR_MODE == "dineros":
        return render_template('dineros.html')
    else:
        return render_template('index.html')

@app.route('/models/<path:name>')
def models(name):
    if not MODELS_DIR or not name.endswith('.pnml'):
        abort(404)
    return send_from_directory(MODELS_DIR, name)

if __name__ == '__main__':
    # Set up the argument parser
    parser = argparse.ArgumentParser(description="Petri Net Editor Server")
    parser.add_argument(
        '--dineros', 
        action='store_true', 
        help='Launch the Dineros configuration of the editor'
    )
    parser.add_argument(
        '--host',
        default='127.0.0.1',
        help='Address to listen on (default: 127.0.0.1; use 0.0.0.0 inside a container)'
    )
    parser.add_argument('--port', type=int, default=5000, help='Port to listen on (default: 5000)')
    parser.add_argument('--models', help='folder with .pnml files served at /models/<file>')
    
    args = parser.parse_args()
    if args.models:
        MODELS_DIR = os.path.abspath(args.models)

    # Determine mode based on arguments
    if args.dineros:
        EDITOR_MODE = "dineros"
        print("Starting Petri Net Editor in DINEROS mode...")
    else:
        print("Starting Petri Net Editor in DEFAULT mode...")

    print(f"Open your browser to: http://localhost:{args.port}")
    app.run(debug=True, host=args.host, port=args.port)
