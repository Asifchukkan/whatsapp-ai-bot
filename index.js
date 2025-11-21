const express = require("express");
const bodyParser = require("body-parser");
const axios = require("axios");

const app = express();
app.use(bodyParser.json());

// Environment variables (we'll set these later on Render)
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || "my_verify_token";
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;      // Meta WhatsApp Cloud API token
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;    // WhatsApp phone number ID
const GROQ_API_KEY = process.env.GROQ_API_KEY;          // or other AI provider key

// Call AI model (Groq Llama 3 example)
async function callLLM(userText) {
  try {
    const resp = await axios.post(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        model: "llama3-70b-8192",
        messages: [
          {
            role: "system",
            content:
              "You are a helpful WhatsApp assistant. Answer clearly, briefly and politely."
          },
          { role: "user", content: userText }
        ]
      },
      {
        headers: {
          Authorization: `Bearer ${GROQ_API_KEY}`,
          "Content-Type": "application/json"
        },
        timeout: 30000
      }
    );

    return resp.data.choices[0].message.content.trim();
  } catch (err) {
    console.error("LLM error:", err.response?.data || err.message);
    return "Sorry, I'm having trouble replying right now. Please try again later.";
  }
}

// Send WhatsApp message via Cloud API
async function sendWhatsAppMessage(to, text) {
  const url = `https://graph.facebook.com/v20.0/${PHONE_NUMBER_ID}/messages`;

  try {
    await axios.post(
      url,
      {
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body: text }
      },
      {
        headers: {
          Authorization: `Bearer ${WHATSAPP_TOKEN}`,
          "Content-Type": "application/json"
        }
      }
    );
  } catch (err) {
    console.error(
      "Error sending WhatsApp message:",
      err.response?.status,
      err.response?.data || err.message
    );
  }
}

// Webhook verification (GET) – used once when registering webhook
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  } else {
    return res.status(403).send("Verification failed");
  }
});

// Webhook receiver (POST) – handles incoming messages
app.post("/webhook", async (req, res) => {
  try {
    const data = req.body;
    const entry = data.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;

    if (value?.messages) {
      const message = value.messages[0];
      const from = message.from;
      const type = message.type;

      if (type === "text") {
        const userText = message.text.body;

        // Get AI reply
        const reply = await callLLM(userText);

        // Send reply back to user
        await sendWhatsAppMessage(from, reply);
      }
    }
  } catch (err) {
    console.error("Webhook error:", err.message);
  }

  // Always respond 200 to WhatsApp
  res.sendStatus(200);
});

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`WhatsApp AI bot running on port ${PORT}`));
