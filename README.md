<div dir="rtl">

# Kurdish Voice

باخڤە، ئەز دێ نڤیسم.

بەرنامەیەکە ئاخفتنا کوردی دکەتە نڤیسین، ب زاراڤێن بادینی و سۆرانی. دەنگێ تە ژ تێلەفۆنا تە دەرناکەڤیت.

</div>

**Open it:** https://chalangsheikh.github.io/Kurdish-voice/

Kurdish Voice turns spoken Kurdish into writing, in Badini and Sorani. Speech recognition runs in the visitor's own browser, so recordings are never uploaded. After the first visit it also opens without internet.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `style.css` | The page and its look |
| `app.js` | Words in both dialects, microphone, text tools, the kilim |
| `engine.js` | Sound to features, and features to text (Web Worker) |
| `models/` | The speech model |
| `ort/` | ONNX Runtime Web 1.23.0 |
| `sw.js` | Opens the page without internet |

There is no build step. To try it on your own computer: `python3 -m http.server`, then open `http://localhost:8000`.

## Accuracy

The model's author reports these word / letter error rates on speech the model had not heard: Sorani 28.5% / 8.8% (FLEURS), Kurmanji and Badini 40.4% / 11.6% (Common Voice). Text needs checking, above all in Badini.

## Credits and licences

- **Speech model:** Homam Kurdish Voice v2.6 (ZF2.6 Small SOUP 70/30) by Ayoob Nazi, [source](https://github.com/homam931/kurdish-asr-models), [DOI](https://doi.org/10.5281/zenodo.25483497), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The model files are unchanged; only their names are shorter.
- **ONNX Runtime Web:** Microsoft, MIT.
- **Fonts:** Noto Naskh Arabic, Vazirmatn and Marcellus, SIL Open Font License 1.1.
