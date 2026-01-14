Q-Commerce Routing UI Project (Map-enabled)
-----------------------------------------

Run locally:

1. Create virtualenv and install dependencies:
   python -m venv venv
   
   source venv/bin/activate   # or venv\Scripts\activate on Windows
   pip install -r requirements.txt

2. (Optional) Train model using CSVs placed in backend/../data/
   python -m backend.train_model
   OR via UI: open the app and click Train Model

3. Start server:
   env\Scripts\activate
   uvicorn backend.api:app --reload --port 8000

4. Open http://127.0.0.1:8000/ in your browser.
"# Route_optimization_quickcommerce" 
