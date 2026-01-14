#!/bin/bash
# Fix venv to use Python 3.11 (required for ortools)

cd "/Users/omkarmadkar07/Desktop/routeoptimizer (2)/routeoptimizer"

echo "🔄 Recreating venv with Python 3.11..."

# Deactivate current venv if active
deactivate 2>/dev/null || true

# Remove old venv
if [ -d "venv" ]; then
    echo "⚠️  Removing old venv..."
    rm -rf venv
fi

# Create new venv with Python 3.11
echo "📦 Creating new venv with Python 3.11..."
python3.11 -m venv venv

# Activate and upgrade pip
source venv/bin/activate
pip install --upgrade pip

# Install all requirements
echo "📥 Installing requirements..."
pip install -r requirements.txt

# Verify ortools installation
echo "✅ Verifying ortools installation..."
python -c "import ortools; print('✅ ortools imported successfully')" || {
    echo "❌ Failed to import ortools"
    exit 1
}

# Verify backend imports
echo "✅ Verifying backend imports..."
cd backend
python -c "import sys; sys.path.insert(0, '..'); from optimizer import solve_routes; print('✅ optimizer imported successfully')" || {
    echo "❌ Failed to import optimizer"
    exit 1
}

cd ..

echo ""
echo "✅ Venv fixed! Now start the server with:"
echo "   source venv/bin/activate"
echo "   uvicorn backend.api:app --reload"
