# Getting started with Voice AI

Voximplant connects real-time conversational AI models, LLMs, and speech engines directly to telephone lines, SIP trunks, mobile apps, and WhatsApp.

Instead of writing custom WebSocket proxies, wrestling with Asterisk, or managing audio jitter buffers, you write a few lines of JavaScript in Voximplant's cloud runtime (VoxEngine). Voximplant handles the carrier telephony, voice activity detection (VAD), and audio streaming while your chosen AI model handles the conversation.

This guide walks you through setting up your workspace, choosing your pipeline architecture, and deploying your first live voice agent.

---

## Core concepts

You only need to know five concepts to build Voice AI agents on Voximplant:

* **Application**: The project workspace that holds your agent code, credentials, phone numbers, and routing rules.
* **Scenario**: A JavaScript file executed in the cloud whenever a call starts. This is where you configure your AI model connector (such as OpenAI, Gemini, or ElevenLabs) and handle call events.
* **Routing rule**: The trigger that tells Voximplant which scenario to launch when a call arrives or an API request is made.
* **Phone number**: A virtual phone number (local, mobile, or toll-free) that callers dial to speak with your agent, or that your agent uses as an outbound Caller ID.
* **Secrets**: An encrypted vault inside your application for safely storing provider API keys (`OPENAI_API_KEY`, `ELEVENLABS_API_KEY`) without hardcoding them in your scenario.

---

## Workspace setup

Follow these steps to set up your Voice AI environment:

<Steps>
  <Step title="Create an account">
    Sign up at [manage.voximplant.com/auth/sign_up](https://manage.voximplant.com/auth/sign_up). Choose an **Account name** (this serves as your global namespace), confirm your email, and log in to the [Control Panel](https://manage.voximplant.com).
  </Step>

  <Step title="Create an application">
    In the left navigation menu, go to **Applications** and click **Create application**. Enter a descriptive name (for example, `customer-agent`) and click **Create**. Click on the application to open its workspace.
  </Step>

  <Step title="Create your agent scenario">
    Navigate to the **Scenarios** tab and click **Create scenario** (or **+**). Name your file (e.g., `agent.js`).

    Paste the starter code below into the Cloud IDE and click **Save**:

```javascript title="agent.js"
VoxEngine.addEventListener(AppEvents.CallAlerting, (e) => {
  const call = e.call;

  // Answer call with low-latency audio settings
  call.answer({
    disableDtxForAudio: true, // Disables discontinuous transmission to prevent audio clipping
  });

  call.addEventListener(CallEvents.Connected, () => {
    // Your Voice AI connector (e.g. OpenAI Realtime, ElevenLabs, Gemini) connects here
    call.say("Hello! Your Voice AI agent is connected.", {
      voice: VoiceList.Amazon.en_US_Joanna,
    });
  });

  call.addEventListener(CallEvents.PlaybackFinished, () => {
    call.hangup();
  });
});
```

    <Warning title="Crucial: Disable DTX for Voice AI">
    Always pass `disableDtxForAudio: true` when answering calls for Voice AI. Discontinuous Transmission (DTX) suppresses background noise by pausing packets, which causes audio clipping and false turn-detection interrupts during real-time speech.
    </Warning>
  </Step>

  <Step title="Configure a routing rule">
    Go to the **Routing** tab and click **New rule**:
    * **Name**: Enter `inbound-rule`.
    * **Pattern**: Enter `.*` (this regular expression matches all incoming calls).
    * **Assigned scenarios**: Select your `agent.js` scenario.
    * Click **Save**.
  </Step>

  <Step title="Save your AI API keys in Secrets">
    Never hardcode provider API keys into scenarios. Open the **Secrets** tab in your application, click **Add secret**, and store your credentials (such as `OPENAI_API_KEY` or `ELEVENLABS_API_KEY`). You can access them securely inside your scenario using `VoxEngine.getSecretValue("<KEY_NAME>")`.
  </Step>

  <Step title="Attach a phone number (optional)">
    If you want callers to reach your agent from standard mobile phones or landlines:
    1. Go to **Numbers** → **Buy phone number** and choose a Real or Test number.
    2. Open your application, go to the **Numbers** tab, and click **Attach number**.
    3. Select your number, assign your `inbound-rule`, and click **Attach**.

    <Info title="Testing without a phone number">
    If you are building an in-app voice bot using our Web, iOS, Android, or Flutter SDKs, or testing via the browser softphone under **Testing tools** in the top navigation bar, a phone number is optional.
    </Info>
  </Step>
</Steps>

---

## Pipeline architectures

Once your workspace is ready, choose how your voice agent processes speech and reasoning. Voximplant supports three main architectural patterns:

<CardGroup cols={3}>
  <Card title="Speech-to-speech (S2S)" href="#speech-to-speech">
    **User ↔ LLM**

    Fully integrated Voice AI that offers the lowest overall latency and simplest operational model.
  </Card>
  <Card title="Hybrid-cascade" href="#hybrid-cascade">
    **LLM ↔ TTS**

    Realtime LLM for speech input and reasoning, paired with a specialized neural TTS engine for custom voice branding.
  </Card>
  <Card title="Full cascade" href="#full-cascade">
    **STT ↔ LLM ↔ TTS**

    Independent speech-to-text, reasoning, and speech synthesis stages for maximum provider flexibility and control.
  </Card>
</CardGroup>

### High-level comparison

| Pipeline | Best when you want | Latency | Voice flexibility | Provider flexibility | VoxEngine control |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Speech-to-speech** | Streamlined architecture | Lowest | Limited to native model voices | Medium | Medium |
| **Hybrid-cascade** | Realtime reasoning with custom voices | Low | High | High for TTS-only | High |
| **Full cascade** | Independent control over STT, LLM, and TTS | Higher | High | Highest | Highest |

### Connector support matrix

Voximplant connectors establish low-latency WebSocket channels directly between VoxEngine and provider environments:

| Agent vendor | Direct S2S | Indirect S2S | Hybrid | Cascaded |
| :--- | :---: | :---: | :---: | :---: |
| [OpenAI](/voice-ai/openai/overview) | ✓ | | ✓ | ✓ |
| [Gemini Live](/voice-ai/google/overview) | ✓ | | | |
| [xAI Grok voice agent](/voice-ai/xai/overview) | ✓ | | | |
| [Qwen Cloud](/voice-ai/qwen/overview) | ✓ | | | |
| [Ultravox](/voice-ai/ultravox/overview) | | ✓ | | |
| [ElevenLabs agents](/voice-ai/elevenlabs/overview) | | ✓ | | |
| [Deepgram agents](/voice-ai/deepgram/overview) | | ✓ | | |
| [Cartesia Line agents](/voice-ai/cartesia/overview) | | ✓ | | |
| [Inworld Realtime](/voice-ai/inworld/overview) | | ✓ | | |

---

## Speech-to-speech

Caller audio streams directly from VoxEngine to the provider, and the model streams speech audio directly back into the call.

![Speech-to-speech architecture](../../assets/connectors/s2s-light.png#light)
![Speech-to-speech architecture](../../assets/connectors/s2s-dark.png#dark)

* **How it works**: The model handles speech recognition, reasoning, and speech generation in a single session. VoxEngine manages the phone call, media bridging, and call control.
* **Tradeoffs**: Delivers the lowest possible latency and fewest moving parts. However, you are limited to the provider's built-in voices.

<CardGroup cols={2}>
  <Card title="Advantages" icon="fa-duotone fa-circle-check">
    * Lowest end-to-end latency.
    * Simplest setup with fewer systems to coordinate.
    * Fastest path from prototype to production.
  </Card>
  <Card title="Disadvantages" icon="fa-duotone fa-circle-xmark">
    * Voice choice limited to the provider's native catalog.
    * Less visibility into intermediate text tokens.
  </Card>
</CardGroup>

### S2S connectors

<CardGroup cols={2}>
  <Card title="OpenAI Realtime" href="/voice-ai/openai/overview">
    Direct realtime speech-to-speech with OpenAI.
  </Card>
  <Card title="Gemini Live" href="/voice-ai/google/overview">
    Multimodal audio streaming with Gemini Live on Vertex AI.
  </Card>
  <Card title="xAI Grok Voice Agent" href="/voice-ai/xai/overview">
    Realtime voice interaction with Grok voice agent sessions.
  </Card>
  <Card title="Ultravox" href="/voice-ai/ultravox/overview">
    Speech-native voice agent with built-in tool calling.
  </Card>
  <Card title="ElevenLabs Agents" href="/voice-ai/elevenlabs/overview">
    Conversational agent sessions with human-like voices.
  </Card>
  <Card title="Cartesia Line Agents" href="/voice-ai/cartesia/overview">
    Ultra-low latency speech-to-speech agent flow.
  </Card>
</CardGroup>

---

## Hybrid-cascade

The caller's audio is processed by a realtime multimodal LLM for speech understanding and reasoning, but the model outputs text tokens that are piped into a specialized external TTS engine.

![Half-cascade architecture](../../assets/connectors/half-cascade-light.png#light)
![Half-cascade architecture](../../assets/connectors/half-cascade-dark.png#dark)

* **How it works**: Combines the reasoning speed of multimodal models with the expressive voice customization of dedicated speech synthesis engines.
* **Tradeoffs**: Gives you complete control over brand voice and pronunciation without needing to manage speech-to-text transcription. Introduces slight token-to-audio latency compared to pure S2S.

<CardGroup cols={2}>
  <Card title="Advantages" icon="fa-duotone fa-circle-check">
    * Access to custom voice clones and specialized brand voices.
    * Decouples reasoning pricing from voice generation costs.
    * Fast turn-taking with sub-second speech delivery.
  </Card>
  <Card title="Disadvantages" icon="fa-duotone fa-circle-xmark">
    * Requires managing two separate provider connections.
    * Slightly higher latency than end-to-end speech-to-speech.
  </Card>
</CardGroup>

### Hybrid-cascade connectors

<CardGroup cols={2}>
  <Card title="OpenAI + Cartesia" href="/voice-ai/openai/half-cascade-cartesia">
    OpenAI Realtime reasoning paired with Cartesia Sonic TTS.
  </Card>
  <Card title="OpenAI + ElevenLabs" href="/voice-ai/openai/half-cascade-elevenlabs">
    OpenAI Realtime reasoning paired with ElevenLabs streaming voice clones.
  </Card>
  <Card title="OpenAI + Inworld" href="/voice-ai/openai/half-cascade-inworld">
    OpenAI Realtime reasoning with Inworld character voices.
  </Card>
  <Card title="Grok Realtime TTS" href="/voice-ai/speech/grok-tts">
    xAI streaming TTS for half-cascade voice output.
  </Card>
</CardGroup>

---

## Full cascade

Separates speech-to-text (STT), reasoning (LLM), and text-to-speech (TTS) into independent, interchangeable stages.

![Full-cascade architecture](../../assets/connectors/cascaded-light.png#light)
![Full-cascade architecture](../../assets/connectors/cascaded-dark.png#dark)

* **How it works**: VoxEngine transcribes caller audio with an STT provider (e.g., Deepgram), sends text to an LLM or custom OpenAI-compatible endpoint, and pipes generated responses to a TTS provider. Voice activity detection and barge-in are managed explicitly using [Agentic VoiceDSP](/voice-ai/speech-flow-control/agentic-voicedsp).
* **Tradeoffs**: Provides maximum freedom to mix and match providers, inject custom business logic between stages, and fine-tune latency or costs. Requires careful orchestration of turn-taking and buffer timing.

<CardGroup cols={2}>
  <Card title="Advantages" icon="fa-duotone fa-circle-check">
    * Swap any STT, LLM, or TTS provider without rewriting telephony logic.
    * Use self-hosted models or private cloud endpoints (BYO-LLM).
    * Explicit control over VAD, barge-in thresholds, and interruption handling.
  </Card>
  <Card title="Disadvantages" icon="fa-duotone fa-circle-xmark">
    * Higher operational complexity.
    * Requires configuring turn-taking and speech timers explicitly.
  </Card>
</CardGroup>

### Full cascade guides

<CardGroup cols={2}>
  <Card title="Deepgram + Groq + Inworld" href="/voice-ai/bring-your-own-llm/full-cascade-groq">
    Independent STT, Groq LPU reasoning, and Inworld TTS.
  </Card>
  <Card title="Microsoft + Grok + Grok TTS" href="/voice-ai/bring-your-own-llm/grok-full-cascade">
    Azure STT, xAI text reasoning, and Grok Realtime TTS.
  </Card>
  <Card title="Agentic VoiceDSP" href="/voice-ai/speech-flow-control/agentic-voicedsp">
    Turnkey VAD, turn detection, and noise suppression orchestration.
  </Card>
  <Card title="Bring your own LLM" href="/voice-ai/bring-your-own-llm">
    Connect private endpoints, Ollama, or vLLM to telephony.
  </Card>
</CardGroup>

---

## Choosing your progression

We recommend this path when building Voice AI systems:

1. **Start with Speech-to-speech** to validate your prompt, conversational latency, and user experience immediately.
2. **Move to Hybrid-cascade** if you need a specific brand voice clone or pronunciation styling that native multimodal models do not offer.
3. **Move to Full cascade** if your application requires private model hosting, custom enterprise vocabularies, or independent provider switching.