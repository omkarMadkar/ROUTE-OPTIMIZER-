@echo off
echo =================================================
echo    Route Optimization with Google Maps Setup
echo =================================================
echo.

echo Step 1: Setting up environment variables
echo.
echo Please follow these steps to get your Google Maps API key:
echo.
echo 1. Go to https://console.cloud.google.com/
echo 2. Create a new project or select existing one
echo 3. Enable these APIs:
echo    - Maps JavaScript API
echo    - Geocoding API
echo    - Directions API (optional)
echo 4. Create credentials (API key)
echo 5. Restrict the API key to your domain for security
echo.

set /p GOOGLE_API_KEY="Enter your Google Maps API Key (or press Enter to skip): "

if not "%GOOGLE_API_KEY%"=="" (
    echo Setting GOOGLE_MAPS_API_KEY environment variable...
    setx GOOGLE_MAPS_API_KEY "%GOOGLE_API_KEY%"
    echo Environment variable set successfully!
    echo.
    echo Note: You may need to restart your terminal for the changes to take effect.
) else (
    echo Skipping API key setup. You can set it later using:
    echo setx GOOGLE_MAPS_API_KEY "your_api_key_here"
)

echo.
echo =================================================
echo    Starting the application...
echo =================================================
echo.

echo Installing/updating Python dependencies...
pip install -r requirements.txt

echo.
echo Starting FastAPI server...
echo Open your browser to:
echo - Google Maps version: http://localhost:8000/google
echo - Original version: http://localhost:8000/
echo.

cd backend
python -m uvicorn api:app --reload --host 0.0.0.0 --port 8000