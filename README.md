# LabelLens

LabelLens reads visible information from packaged-food label images, preserves OCR uncertainty, and provides exact-match explanations from local ingredient, additive, and nutrition catalogues. It does not independently verify product claims or provide personalized health advice.

## Implemented features

- Capture label images with a camera or upload them, then submit one or more views for OCR extraction.
- View extracted product, ingredient, allergen, nutrition, and packaging fields with uncertainty and missing-value states.
- Look up exact ingredient aliases, additive names/INS codes, and nutrition labels in curated local catalogues.
- View registered source references and their stated limitations.
- Compare saved scans, search local history, save scans, and group them into collections. Scan data is stored in this browser when history saving is enabled; original photos are not stored in history.
- Ask questions about a selected scan. The answer endpoint sends the question, extracted label data, and relevant catalogue context to Gemini.
- View extracted package text and an official FSSAI claims-regulation index for manual reference. Claim assessments remain **Not assessed**.

## Architecture

- **Frontend:** React, React Router, and Vite. The router is in `src/App.jsx`; pages are in `src/pages`; shared layout and components are in `src/components`; scan and preference state are in `src/state`.
- **Frontend API client:** `src/api/labelLensApi.js` calls relative `/api` paths. The Vite development server proxies `/api` and `/health` to `http://127.0.0.1:8000`.
- **Backend:** `backend.py` is a FastAPI application. It validates image signatures and request sizes, applies process-local rate limits, and calls the Gemini client configured in `gemini_ocr.py` for scan and Ask requests.
- **Knowledge:** JSON catalogues are in `knowledge/data`. Ingredient, additive, and nutrition matching and source resolution are implemented in `knowledge/services`.
- **Persistence:** scan history and preferences use browser `localStorage`. This is local to the browser and is not an account or server backup.

## Prerequisites

- Node.js **20.19+ or 22.12+** and npm, as required by the Vite version in `package-lock.json`.
- Python 3.10 or newer and pip. Use a virtual environment for backend dependencies.
- A Gemini API key for live image analysis and Ask requests. Automated tests use a dummy key and do not call Gemini.

## Install

From the repository root, install frontend dependencies and create a Python virtual environment:

```powershell
npm ci
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

On macOS or Linux, create and activate the environment with `python3 -m venv .venv` and `source .venv/bin/activate`; copy the template with `cp .env.example .env`.

Edit `.env` locally and replace the `GEMINI_API_KEY` placeholder with your own key. Do not commit `.env` or paste the key into source code. `.gitignore` excludes `.env` and explicitly permits the placeholder-only `.env.example` file.

`requirements.txt` names the direct Python packages used by the app but does not pin versions. Resolve and lock approved versions before production deployment.

## Environment variables

`GEMINI_API_KEY` is required when the backend starts. The other variables are optional; defaults below come from `backend.py`.

| Variable | Default | Purpose |
|---|---:|---|
| `LABEL_LENS_CORS_ORIGINS` | `http://localhost:5173` | Comma-separated exact browser origins; wildcard origins are ignored. |
| `LABEL_LENS_MAX_IMAGE_BYTES` | `8388608` | Maximum size of each uploaded image. |
| `LABEL_LENS_MAX_REQUEST_BYTES` | `20971520` | Maximum `/api/analyse` request size. |
| `LABEL_LENS_MAX_JSON_REQUEST_BYTES` | `262144` | Maximum JSON request size for understanding and Ask endpoints. |
| `LABEL_LENS_RATE_LIMIT_WINDOW_SECONDS` | `60` | Rate-limit window. |
| `LABEL_LENS_ANALYSE_RATE_LIMIT` | `5` | `/api/analyse` requests per window and peer address. |
| `LABEL_LENS_UNDERSTAND_RATE_LIMIT` | `60` | `/api/understand` requests per window and peer address. |
| `LABEL_LENS_NUTRITION_UNDERSTAND_RATE_LIMIT` | `60` | `/api/nutrition/understand` requests per window and peer address. |
| `LABEL_LENS_ASK_RATE_LIMIT` | `10` | `/api/ask` requests per window and peer address. |
| `LABEL_LENS_MAX_UNDERSTAND_INGREDIENTS` | `200` | Maximum entries in one `/api/understand` request. |
| `LABEL_LENS_MAX_UNDERSTAND_INGREDIENT_LENGTH` | `1000` | Maximum characters in one ingredient entry. |

## Run locally

Start the backend from the repository root in the activated Python environment:

```powershell
python -m uvicorn backend:app --host 127.0.0.1 --port 8000 --reload
```

In a second terminal, start the frontend:

```powershell
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`). Keep the development frontend on that origin or set `LABEL_LENS_CORS_ORIGINS` to the exact origin Vite selected. `npm run preview` previews the frontend build; it does not configure the production `/api` reverse proxy.

## API endpoints

All paths are served by FastAPI. The browser uses the Vite proxy during development.

| Method and path | Request | Purpose and response |
|---|---|---|
| `GET /health` | None | Returns `status` and `service` for a basic process health check. It does not verify a live Gemini request. |
| `POST /api/analyse` | `multipart/form-data`; optional file fields `front`, `ingredients`, and `nutrition`, with at least one image | Runs Gemini label extraction. A successful response contains `status`, `images_received`, `data`, and `validation_warnings`. Image size, request size, signatures, and request frequency are checked. |
| `POST /api/understand` | `{"ingredients": ["..."]}` | Existing ingredient understanding contract. Returns `status`, `total_ingredients`, `known_ingredients`, `ingredient_explanations`, and `additive_explanations`. This endpoint does not call Gemini. |
| `POST /api/nutrition/understand` | `{"nutrition": { ... }}` using the extracted nutrition object | Returns `status`, `total_values`, `known_values`, and `nutrition_explanations`. Matching is exact; unknown or ambiguous rows are not guessed. |
| `POST /api/ask` | `{"question": "...", "label": { ...raw extraction... }, "response_language": "..."}` | Calls Gemini with extracted label data and server-resolved catalogue context. Returns `answer`, checked `evidence_paths`, registered `source_references`, and `response_language`. This can incur Gemini charges when used. |
| `GET /api/claims/references` | None | Returns the registered FSSAI reference with `status: "reference_only"` and `assessment_status: "not_assessed"`. It does not evaluate a package claim. |

The analysis endpoint treats multiple uploaded images as views of the same product. Do not combine images from different products in one request.

## Automated checks

With frontend dependencies installed and the Python environment active:

```powershell
npm run test:all
npm run lint
npm run build
```

`npm run test:all` runs Node frontend contract/normalization tests and Python `unittest` API/catalogue tests. Python API tests patch dotenv loading and mock the Gemini answer function; they do not read `.env` or make paid Gemini calls. `npm run build` writes the production bundle to `dist/`.

## Limitations

- OCR validation checks the broad response structure, not every nested value or transcription. The model-generated `uncertain_fields` are not calibrated confidence scores; verify critical values against the package.
- Ingredient, additive, and nutrition explanations cover only curated catalogues and exact aliases. They do not classify a product as healthy or unhealthy.
- Ask source IDs and label paths are checked against supplied context, but the generated answer text is not independently verified for factual entailment. Questions and extracted text are sent to Gemini; scan images are not included in Ask requests.
- The interface, OCR output, and catalogue text are English. Ask responses can be requested in supported languages, but the rest of the interface is not translated.
- Claim assessments remain **Not assessed**. The registered FSSAI index is for manual reference only; no claim extraction, legal evaluation, or product-level verdict is implemented.
- Scan history is browser-local and can be lost if browser storage is cleared. There is no user account or server-side backup.
- Rate limiting is in-process and keyed by the direct peer address. It resets on restart and is not shared between workers; behind a reverse proxy, the peer address may be the proxy.

## Production preparation (not a completed deployment)

The repository contains a frontend build and FastAPI app, but no tested production deployment configuration. Before exposing it publicly:

1. Pin and audit Python dependency versions; retain the npm lockfile and install frontend packages with `npm ci`.
2. Store `GEMINI_API_KEY` in the hosting platform's secret manager. Do not deploy `.env` or `.env.example` as a credential source.
3. Set `LABEL_LENS_CORS_ORIGINS` to exact HTTPS frontend origins and terminate TLS at a trusted ingress.
4. Serve the built `dist/` assets and configure a same-origin reverse proxy for `/api` and `/health` to FastAPI.
5. Add authentication or abuse controls and shared, distributed rate limits at the gateway. Process-local limits are insufficient for multi-worker or public deployment, especially for paid Gemini endpoints.
6. Configure platform request limits, timeouts, monitoring, backups, and privacy/retention disclosures.
7. Deploy to staging, verify health and API behavior with approved test data, and review provider costs before public access.

No public deployment or production staging test has been performed as part of this repository work.

## Vite and lint references

The React Compiler is not enabled in this project. The Vite React plugin uses Oxc; the alternative SWC plugin remains available if the project later chooses to switch.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
