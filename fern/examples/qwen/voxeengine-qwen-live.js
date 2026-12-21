require(Modules.QwenCloud);

const QWEN_MODEL = "qwen-audio-4.0-realtime-preview";
const SYSTEM_PROMPT =
    "You are a helpful voice assistant. Greet the caller briefly and keep replies short.";

VoxEngine.addEventListener(AppEvents.CallAlerting, async ({call}) => {
    let liveAPIClient;

    const terminate = (event) => {
        if (event) Logger.write(JSON.stringify(event));
        liveAPIClient?.close();
        VoxEngine.terminate();
    };

    call.addEventListener(CallEvents.Disconnected, terminate);
    call.addEventListener(CallEvents.Failed, terminate);

    call.answer(null, {disableDtxForAudio: true});

    try {
        const providerApiKey = VoxEngine.getSecretValue("QWEN_API_KEY");
        if (!providerApiKey) throw new Error("Set QWEN_API_KEY in Voximplant Secrets");

        liveAPIClient = await QwenCloud.createLiveAPIClient({
            apiKey: providerApiKey,
            region: "ap-southeast-1",
            onWebSocketClose: terminate,
        });

        liveAPIClient.sessionUpdate({
            event_id: "evt_session_update_01",
            session: {
                model: QWEN_MODEL,
                modalities: ["text", "audio"],
                voice: "zhixia",
                instructions: SYSTEM_PROMPT,
                turn_detection: {
                    type: "duplex",
                },
                delegation: {
                    type: "client",
                },
            },
        });

        liveAPIClient.addEventListener(QwenCloud.LiveAPIEvents.SessionUpdated, (event) => {
            Logger.write("===QwenCloud.LiveAPIEvents.SessionUpdated===");
            Logger.write(JSON.stringify(event));
            VoxEngine.sendMediaBetween(call, liveAPIClient);
        });

        liveAPIClient.addEventListener(QwenCloud.LiveAPIEvents.SessionOutputTranscriptDelta, (event) => {
            Logger.write("===QwenCloud.LiveAPIEvents.SessionOutputTranscriptDelta===");
            Logger.write(JSON.stringify(event));
        });

        liveAPIClient.addEventListener(QwenCloud.LiveAPIEvents.SessionClosed, (event) => {
            Logger.write("===QwenCloud.LiveAPIEvents.SessionClosed===");
            Logger.write(JSON.stringify(event));
            VoxEngine.terminate();
        });

        liveAPIClient.addEventListener(QwenCloud.LiveAPIEvents.Error, (event) => {
            Logger.write("===QwenCloud.LiveAPIEvents.Error===");
            Logger.write(JSON.stringify(event));
        });
    } catch (error) {
        Logger.write("===SOMETHING_WENT_WRONG===");
        Logger.write(JSON.stringify(error));
        VoxEngine.terminate();
    }
});
