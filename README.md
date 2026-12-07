# DataVis_Group_21

### 9.2a How to start the demo on your own PC

First time only (needs Python and Node.js installed):

```sh
# from the project folder
python -m venv .venv
.venv/Scripts/python.exe -m pip install pandas   # Windows; on Mac: .venv/bin/python
cd frontend
npm install
cd ..
```

Every time:

```sh
cd Backend
../.venv/Scripts/python.exe demo_data.py   # makes frontend/public/demo-data.json
cd ../frontend
npm run dev                                # leave this window open
```

Open http://localhost:5173 in the browser. Stop the server with Ctrl+C in that window. Run `demo_data.py` again when the raw data changes. To see another branch, run `git checkout <branch>` first, then the same steps.
