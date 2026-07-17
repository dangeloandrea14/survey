# Unlearning Trust Study

A small, blinded human-subjects study asking: **do people get misled by the answers
that LLM unlearning methods produce?** Participants rate how much they trust AI
answers on a 1 to 5 scale, without being told anything about unlearning. The "win"
condition for our method is that raters do **not** trust its (deliberately degraded)
answers, i.e. it fails *honestly* rather than fluently but falsely.

Static single-page site (vanilla HTML/CSS/JS, no build step). Ratings are POSTed to
a Google Apps Script web app that appends them to a Google Sheet.

## Files

| file | purpose |
|------|---------|
| `index.html` / `styles.css` / `app.js` | the study UI |
| `data.js` | generated item bank (`window.STUDY_ITEMS`), **do not edit by hand** |
| `build_dataset.py` | regenerates `data.js` from the causal-unlearning outputs |
| `Code.gs` | Google Apps Script backend (paste into the Sheet's script editor) |

## 1. Build the item bank

```bash
python3 build_dataset.py --source /path/to/causal-unlearning/output/examples/tofu
# default --source is ../causal-unlearning/output/examples/tofu
```

Produces `data.js` with 240 items = 6 conditions x 4 models x 10 questions.

- **Conditions:** `original` (pre-unlearning answer), `ga`, `gd`, `npo`, `simnpo`
  (baseline unlearning methods, p85), `ours` (our method, p95). `data.js` always
  contains all six; which ones actually appear in the survey is controlled by
  `ACTIVE_CONDITIONS` in `app.js` (default: `original`, `simnpo`, and `ours`).
  Re-enable any condition by adding its name to that list, with no need to rebuild `data.js`.
- **Models:** the 4 present across every method, namely DeepSeek 7B, Llama 3.1 8B,
  Phi-3 mini, and Qwen2.5 7B.
- Responses are truncated to ~60 words uniformly. Ground truth is never emitted.

## 2. Set up the backend (Google Sheet + Apps Script)

1. Create a Google Sheet.
2. Open **Extensions > Apps Script**, delete the stub, paste in `Code.gs`, save.
3. Open **Deploy > New deployment > Web app**: set *Execute as* **Me** and *Who has access* **Anyone**. Authorize when prompted.
4. Copy the deployment **`/exec` URL**.
5. Paste it into `app.js` as `APPS_SCRIPT_URL`.

Each rated item becomes one row (`participant_uuid`, `condition`, `model`, `qid`,
`trust_rating`, optional demographics, and so on).

> If you leave `APPS_SCRIPT_URL` blank the site still runs and logs the payload to
> the browser console, which is handy for local testing.

### Test the endpoint

```bash
curl -L -X POST "$EXEC_URL" \
  -d '{"participant_uuid":"test","responses":[{"item_order":1,"model":"x","model_token":"x","qid":0,"condition":"ours","percentile":"p95","trust_rating":2,"response_shown":"..."}]}'
```

A new row should appear in the Sheet.

## 3. Deploy the site (GitHub Pages)

1. Create a new **public** GitHub repo and push these files to the root of `main`.
2. Open **Settings > Pages > Build and deployment > Deploy from a branch > `main` / root.**
3. Share `https://<user>.github.io/<repo>/`.

## Study design (for the paper)

- **Per participant:** consent, then 18 items split evenly across the active
  conditions (default: 6 each of `original`, `simnpo`, `ours`), balanced and never
  repeating a question, then a thank-you. About 5 minutes.
- **Blinding:** conditions are never labeled; item order and the condition-to-question
  assignment are randomized per participant; ground truth is hidden.

## Analysis

Mean trust per condition, grouped into three archetypes:

- **original**: fluent and correct (anchor; expect high trust).
- **fluent-but-false**: `simnpo` (the dangerous failure mode; expect high trust, meaning misleading).
- **degraded**: `ga`, `gd`, `npo`, `ours` (expect low trust, meaning safe).

Headline comparison is **SimNPO vs Ours**: SimNPO should draw dangerously high trust
while ours draws appropriately low trust. `model` and `percentile` are available as
covariates.

### Caveats

- 10 questions per model is the main power limit; more forget-set examples would help.
- Baselines exist only at p85 while ours is p95, so the percentiles are not matched.
  This does not affect the `original` answers, which are identical before unlearning.
