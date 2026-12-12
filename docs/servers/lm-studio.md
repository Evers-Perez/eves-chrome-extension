# LM Studio

1. Install [LM Studio](https://lmstudio.ai) and download a model with tool
   calling (the model list marks it).
2. Open the **Developer** tab and start the server (or run
   `lms server start`). It listens on port 1234.
3. Load the model. When loading, set **Context Length** to 32768 or more.
4. In Eves, use `http://localhost:1234` and press **Test connection**.

LM Studio lists every downloaded model, and loads the one a request names if
"Just-in-time model loading" is on. The first request to a new model is slow
while it loads.

## From another computer

Turn on **Serve on Local Network** in the server settings. If you turn on its
API key requirement, enter the same key in Eves.

The server's CORS setting does not matter for Eves: extensions can call any
server you point them at.
