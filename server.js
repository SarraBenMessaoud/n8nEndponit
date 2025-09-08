// import express from "express";
// import ffmpeg from "fluent-ffmpeg";
// import ffmpegPath from "ffmpeg-static";
// import fs from "fs";
// import path from "path";
// import { promisify } from "util";
// import { pipeline } from "stream";

// const app = express();
// const PORT = process.env.PORT || 3000;
// const writeFileAsync = promisify(fs.writeFile);

// ffmpeg.setFfmpegPath(ffmpegPath);

// // Middleware to parse raw body
// app.use(express.raw({ type: "audio/mp3", limit: "10mb" }));

// // POST /convert
// app.post("/convert", async (req, res) => {
//   console.log("Request received for conversion");
//   console.log("Raw body length:", req.body.length);

//   if (!req.body || req.body.length === 0) {
//     return res.status(400).json({ error: "No data received." });
//   }

//   const tempDir = "uploads";
//   if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);
//   const inputPath = path.join(tempDir, `input_${Date.now()}.mp3`);
//   const outputPath = path.join(tempDir, `output_${Date.now()}.ogg`);

//   try {
//     // Write the raw body to a temporary file
//     await writeFileAsync(inputPath, req.body);

//     ffmpeg(inputPath)
//       .audioCodec("libopus")
//       .format("ogg")
//       .on("end", () => {
//         const oggFile = fs.readFileSync(outputPath);
//         res.setHeader("Content-Type", "audio/ogg");
//         res.setHeader("Content-Disposition", "attachment; filename=converted.ogg");
//         res.send(oggFile);

//         // Clean up files
//         fs.unlinkSync(inputPath);
//         fs.unlinkSync(outputPath);
//       })
//       .on("error", (err) => {
//         console.error("FFmpeg error:", err);
//         res.status(500).json({ error: "Conversion failed." });
//         if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
//         if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
//       })
//       .save(outputPath);
//   } catch (err) {
//     console.error("Error processing request:", err);
//     res.status(500).json({ error: "Error processing the file." });
//     if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
//   }
// });

// app.get("/", (req, res) => {
//   res.send("Simple MP3 to OGG Converter Server");
// });

// app.listen(PORT, () => {
//   console.log(`OGG converter server running on port ${PORT}`);
// });
import express from "express";
import ffmpeg from "fluent-ffmpeg";
import ffmpegPath from "ffmpeg-static";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { pipeline } from "stream";

const app = express();
const PORT = process.env.PORT || 3000;
const writeFileAsync = promisify(fs.writeFile);

ffmpeg.setFfmpegPath(ffmpegPath);

// Middleware to parse different content types
app.use(express.raw({ type: "audio/mp3", limit: "10mb" }));
app.use(express.json({ limit: "10mb" })); // For JSON requests
app.use(express.urlencoded({ extended: true, limit: "10mb" })); // For form data

// ElevenLabs configuration
const ELEVENLABS_API_URL = 'https://api.elevenlabs.io/v1';

// Helper function to make ElevenLabs API requests
async function makeElevenLabsRequest(endpoint, options = {}) {
  const apiKey = "sk_a41807bb6a170dfefc3aef21692db23ac5b4dcd30d4ad240";
  if (!apiKey) {
    throw new Error('ELEVENLABS_API_KEY environment variable is required');
  }

  const response = await fetch(`${ELEVENLABS_API_URL}${endpoint}`, {
    ...options,
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      ...options.headers
    }
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`ElevenLabs API Error ${response.status}: ${errorText}`);
  }

  return response;
}

// POST /text-to-speech - Convert text to speech using ElevenLabs
app.post("/text-to-speech", async (req, res) => {
  console.log("Text-to-speech request received");
  
  try {
    // Extract parameters from request body
    const {
      text,
      voice_id,
      model_id = 'eleven_monolingual_v1',
      voice_settings = {
        stability: 0.5,
        similarity_boost: 0.5,
        style: 0,
        use_speaker_boost: true
      },
      output_format = 'mp3_44100_128', // ElevenLabs format
      optimize_streaming_latency = 0,
      previous_text = '',
      next_text = '',
      previous_request_ids = [],
      next_request_ids = []
    } = req.body;

    // Validate required parameters
    if (!text || !voice_id) {
      return res.status(400).json({ 
        error: "Missing required parameters. 'text' and 'voice_id' are required." 
      });
    }

    console.log(`Converting text: "${text.substring(0, 50)}..." using voice: ${voice_id}`);

    // Prepare the request payload for ElevenLabs
    const requestBody = {
      text,
      model_id,
      voice_settings
    };

    // Add optional parameters if provided
    if (optimize_streaming_latency) {
      requestBody.optimize_streaming_latency = optimize_streaming_latency;
    }
    if (previous_text) {
      requestBody.previous_text = previous_text;
    }
    if (next_text) {
      requestBody.next_text = next_text;
    }
    if (previous_request_ids.length > 0) {
      requestBody.previous_request_ids = previous_request_ids;
    }
    if (next_request_ids.length > 0) {
      requestBody.next_request_ids = next_request_ids;
    }

    // Make request to ElevenLabs
    const response = await makeElevenLabsRequest(`/text-to-speech/${voice_id}`, {
      method: 'POST',
      headers: {
        'Accept': 'audio/mpeg',
        'Content-Type': 'application/json',
        'xi-output-format': output_format
      },
      body: JSON.stringify(requestBody)
    });

    // Get the audio data
    const audioArrayBuffer = await response.arrayBuffer();
    const audioBuffer = Buffer.from(audioArrayBuffer);

    console.log(`Generated audio: ${audioBuffer.length} bytes`);

    // Set response headers
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', audioBuffer.length);
    res.setHeader('Content-Disposition', 'attachment; filename="speech.mp3"');

    // Send the audio data
    res.send(audioBuffer);

  } catch (error) {
    console.error("Text-to-speech error:", error);
    res.status(500).json({ 
      error: "Text-to-speech conversion failed", 
      details: error.message 
    });
  }
});

// GET /voices - Get available voices from ElevenLabs
app.get("/voices", async (req, res) => {
  console.log("Voices list request received");
  
  try {
    const response = await makeElevenLabsRequest('/voices');
    const voicesData = await response.json();
    
    res.json(voicesData);
  } catch (error) {
    console.error("Get voices error:", error);
    res.status(500).json({ 
      error: "Failed to fetch voices", 
      details: error.message 
    });
  }
});

// GET /user - Get user information from ElevenLabs
app.get("/user", async (req, res) => {
  console.log("User info request received");
  
  try {
    const response = await makeElevenLabsRequest('/user');
    const userData = await response.json();
    
    res.json(userData);
  } catch (error) {
    console.error("Get user info error:", error);
    res.status(500).json({ 
      error: "Failed to fetch user information", 
      details: error.message 
    });
  }
});

// POST /text-to-speech-and-convert - Convert text to speech and then to OGG
app.post("/text-to-speech-and-convert", async (req, res) => {
  console.log("Text-to-speech with OGG conversion request received");
  
  const tempDir = "uploads";
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);
  
  const inputPath = path.join(tempDir, `tts_input_${Date.now()}.mp3`);
  const outputPath = path.join(tempDir, `tts_output_${Date.now()}.ogg`);

  try {
    // First, get audio from ElevenLabs (reuse the logic from above)
    const {
      text,
      voice_id,
      model_id = 'eleven_monolingual_v1',
      voice_settings = {
        stability: 0.5,
        similarity_boost: 0.5,
        style: 0,
        use_speaker_boost: true
      }
    } = req.body;

    if (!text || !voice_id) {
      return res.status(400).json({ 
        error: "Missing required parameters. 'text' and 'voice_id' are required." 
      });
    }

    console.log(`Converting text to speech and then to OGG: "${text.substring(0, 50)}..."`);

    // Get audio from ElevenLabs
    const response = await makeElevenLabsRequest(`/text-to-speech/${voice_id}`, {
      method: 'POST',
      headers: {
        'Accept': 'audio/mpeg',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        text,
        model_id,
        voice_settings
      })
    });

    const audioArrayBuffer = await response.arrayBuffer();
    const audioBuffer = Buffer.from(audioArrayBuffer);

    // Save MP3 to temporary file
    await writeFileAsync(inputPath, audioBuffer);

    // Convert MP3 to OGG using FFmpeg
    ffmpeg(inputPath)
      .audioCodec("libopus")
      .format("ogg")
      .on("end", () => {
        const oggFile = fs.readFileSync(outputPath);
        res.setHeader("Content-Type", "audio/ogg");
        res.setHeader("Content-Disposition", "attachment; filename=speech.ogg");
        res.send(oggFile);

        // Clean up files
        fs.unlinkSync(inputPath);
        fs.unlinkSync(outputPath);
      })
      .on("error", (err) => {
        console.error("FFmpeg error:", err);
        res.status(500).json({ error: "Audio conversion failed." });
        if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
        if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
      })
      .save(outputPath);

  } catch (error) {
    console.error("Text-to-speech and conversion error:", error);
    res.status(500).json({ 
      error: "Text-to-speech and conversion failed", 
      details: error.message 
    });
    if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
  }
});

// Original POST /convert endpoint (unchanged)
app.post("/convert", async (req, res) => {
  console.log("Request received for conversion");
  console.log("Raw body length:", req.body.length);

  if (!req.body || req.body.length === 0) {
    return res.status(400).json({ error: "No data received." });
  }

  const tempDir = "uploads";
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);
  const inputPath = path.join(tempDir, `input_${Date.now()}.mp3`);
  const outputPath = path.join(tempDir, `output_${Date.now()}.ogg`);

  try {
    // Write the raw body to a temporary file
    await writeFileAsync(inputPath, req.body);

    ffmpeg(inputPath)
      .audioCodec("libopus")
      .format("ogg")
      .on("end", () => {
        const oggFile = fs.readFileSync(outputPath);
        res.setHeader("Content-Type", "audio/ogg");
        res.setHeader("Content-Disposition", "attachment; filename=converted.ogg");
        res.send(oggFile);

        // Clean up files
        fs.unlinkSync(inputPath);
        fs.unlinkSync(outputPath);
      })
      .on("error", (err) => {
        console.error("FFmpeg error:", err);
        res.status(500).json({ error: "Conversion failed." });
        if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
        if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
      })
      .save(outputPath);
  } catch (err) {
    console.error("Error processing request:", err);
    res.status(500).json({ error: "Error processing the file." });
    if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
  }
});

// Health check endpoint
app.get("/", (req, res) => {
  res.json({
    message: "Express Server with ElevenLabs TTS",
    endpoints: {
      "/": "This help message",
      "/text-to-speech": "POST - Convert text to speech (returns MP3)",
      "/text-to-speech-and-convert": "POST - Convert text to speech and convert to OGG",
      "/voices": "GET - List available ElevenLabs voices",
      "/user": "GET - Get ElevenLabs user information",
      "/convert": "POST - Convert MP3 to OGG (original endpoint)"
    }
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Make sure to set ELEVENLABS_API_KEY environment variable`);
});