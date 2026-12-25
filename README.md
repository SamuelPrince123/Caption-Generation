# Caption Studio Pages

A static, browser-based caption editor for GitHub Pages. Videos are read on the visitor's device. No backend, Python, database, API key or account is needed.

## Publish on GitHub Pages

1. Create a GitHub repository.
2. Upload the **contents** of this folder to the repository root. Include `index.html`, `styles.css`, `app.js`, `captions.js`, `transcribe.worker.js` and `.nojekyll`.
3. Open **Settings → Pages** in the repository.
4. Under **Build and deployment**, select **Deploy from a branch**, then **main** and **/(root)**. Save.
5. Open the Pages URL shown after deployment. The relative asset paths also work under a repository subdirectory.

## Use

Open a video, choose a language, and generate captions. The first use downloads speech tools and a model from public CDNs. Edit caption text and times, choose size and position, then export or save SRT. Manual lines can be added without downloading the speech model.

## Browser notes

- Chrome and Edge are recommended. Video decoding and recording depend on the browser and codecs.
- Export uses Canvas and MediaRecorder in real time. Keep the tab open and visible until the download is ready. MP4 is used when supported; otherwise the app exports WebM and labels it accordingly.
- Processing is local. The browser contacts jsDelivr and Hugging Face to fetch speech dependencies and model files. A first download needs internet access. Browser storage and memory limits apply.
- Large videos may require substantial memory. Review generated captions for accuracy.
- For local preview, run `python -m http.server 8000` in this folder and open `http://localhost:8000`. Opening the HTML directly as a file will not support module workers reliably.

## Tests

Run `npm test` with Node.js installed. No dependency installation is required.
# Caption-Generation
