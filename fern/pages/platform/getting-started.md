# Getting started

To start building voice, video, or messaging solutions on Voximplant, you need to set up five core building blocks: an **application**, a **scenario**, a **routing rule**, and — depending on your use case — a **phone number** or application **users**.

This guide walks you through setting up your entire environment from scratch and explains how all five components work together.

## Contents

- [Create an application](#create-an-application)
- [Create a scenario](#create-a-scenario)
- [Create a routing rule](#create-a-routing-rule)
- [Buy a phone number](#buy-a-phone-number)
- [Create users](#create-users)
- [Frequently asked questions](#frequently-asked-questions)

---

## Create an application

An application is the top-level container for your project. Similar to a project workspace in other developer platforms, an application isolates your scenarios, routing rules, phone numbers, users, credentials, and integrations from other projects in your account.

Before you write code, rent numbers, or place a call, you must create an application.

### How to create an application

<Steps>
  <Step title="Open Applications">
    Log in to the [Voximplant Control Panel](https://manage.voximplant.com) and click **Applications** in the left navigation menu.
  </Step>
  <Step title="Create a new application">
    Click **Create application** (or the **+** icon).
  </Step>
  <Step title="Configure application name">
    Enter a unique name (for example, `customer-support` or `voice-service`). The name must be unique within your account and can contain alphanumeric characters, hyphens, and underscores.
  </Step>
  <Step title="Save and open workspace">
    Click **Create**. Once created, click the application name in the list to open its workspace.
  </Step>
</Steps>

---

## Create a scenario

A scenario contains the business logic for your application. Scenarios are serverless JavaScript files executed directly inside Voximplant's global media runtime (VoxEngine).

Scenarios use the [ECMAScript 2022](https://402.ecma-international.org/9.0/) standard and run on the [Firefox 115](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/115) SpiderMonkey engine. They define when to answer or initiate calls, synthesize speech (TTS), transcribe audio (STT), bridge media streams, and interact with external APIs.

### How to create a scenario

<Steps>
  <Step title="Navigate to Scenarios">
    Open your application in the [Control Panel](https://manage.voximplant.com) and click the **Scenarios** tab in the sidebar.
  </Step>
  <Step title="Add a new scenario">
    Click **Create scenario** (or the **+** icon).
  </Step>
  <Step title="Write your logic">
    Name your scenario (for example, `main-call-flow.js`) and write or paste your code into the built-in Cloud IDE.
  </Step>
  <Step title="Save changes">
    Click **Save** in the upper-right corner.
  </Step>
</Steps>

Below is a starter scenario that answers an incoming call, plays a text-to-speech greeting, and hangs up:

```javascript title="main-call-flow.js"
VoxEngine.addEventListener(AppEvents.CallAlerting, (e) => {
  const call = e.call;
  
  // 1. Answer the incoming call leg
  call.answer();

  // 2. Play a greeting once the call connects
  call.addEventListener(CallEvents.Connected, () => {
    call.say("Welcome to Voximplant! Your cloud communications platform is ready.", {
      voice: VoiceList.Amazon.en_US_Joanna,
    });
  });

  // 3. Terminate the session after playback completes
  call.addEventListener(CallEvents.PlaybackFinished, () => {
    call.hangup();
  });
});
```

<Info title="Programmatic scenario deployment">
You can also create, update, and manage scenarios programmatically using the [Management API](/overview/how-voximplant-works/management-api) or automate deployments from your local IDE using [VoxEngine CI](/overview/how-voximplant-works/vox-engine-ci).
</Info>

### How scenarios execute

A saved scenario does not run automatically — it requires a **routing rule** to define when and how it executes.

Scenarios can be triggered through three mechanisms:
* **Incoming calls**: When a caller dials a rented phone number, connects via an SDK, or sends a SIP request matching a routing rule.
* **Management API requests**: Trigger outbound workflows by calling API methods such as [StartScenarios](/reference/management-api/reference/scenarios/start-scenarios) or [StartConference](/reference/management-api/reference/scenarios/start-conference).
* **Manual launch**: Test and debug scenarios directly from the Control Panel by selecting a rule and clicking **Run**.

### Sharing code across multiple scenarios

You can split complex application logic across multiple scenario files. When you attach two or more scenarios to the **same routing rule**, VoxEngine executes them within the **same JavaScript execution context**.

This shared context provides two primary advantages:
* **Direct function access**: Functions and variables declared globally in one scenario are immediately accessible in other scenarios bound to the same rule, with no `import` or `export` statements required.
* **Shared module imports**: If you import a module (such as `require(Modules.ASR)`) in the first scenario, that module is automatically available to all subsequent scenarios in that rule.

<Warning title="Avoid global namespace collisions">
Because all scenarios assigned to a single routing rule share the same global scope, ensure you do not declare duplicate global variable or function names across different files.
</Warning>

---

## Create a routing rule

Routing rules act as the switchboard for your Voximplant application. Whenever an incoming phone call, SIP connection, or SDK session reaches the platform, routing rules evaluate the destination and decide which scenario or scenarios to execute.

Without an active routing rule, you cannot make or receive calls, start conferences, or execute any scenario logic.

### How to create a routing rule

<Steps>
  <Step title="Navigate to Routing">
    Open your application in the [Control Panel](https://manage.voximplant.com) and click the **Routing** tab in the sidebar.
  </Step>
  <Step title="Add a new rule">
    Click **New rule** (or the **+** icon).
  </Step>
  <Step title="Configure rule parameters">
    Configure the rule settings:
    * **Rule name**: A descriptive identifier (for example, `inbound-support` or `outbound-dialer`).
    * **Pattern**: A regular expression matched against the destination string (such as the dialed phone number, SIP URI, or SDK user). Use `.*` to match all destinations.
    * **Assigned scenarios**: Drag or select the scenario(s) to execute when this rule is triggered.
    * **Assigned phone numbers** (optional): Bind rented phone numbers directly to this rule so calls to those numbers route immediately to your chosen scenarios.
    * **Video conference switch** (optional): Enable this flag if the scenario creates or hosts multi-party video conferences.
  </Step>
  <Step title="Save rule">
    Click **Save** in the bottom-right corner.
  </Step>
</Steps>

<Warning title="Video conference switch">
If your scenario hosts video conferences, you must enable the **Video conference** flag in the routing rule settings. If disabled, video conference initialization will fail. Conversely, running pure voice calls under a rule with the video conference flag enabled will work, but sessions will be billed at video conference rates.
</Warning>

### How pattern matching works

When traffic reaches your application, Voximplant evaluates your routing rules to find a match:

* **Destination evaluation**: The regex pattern tests against the **destination** (the dialed number, SIP username, or target SDK user) — not the caller ID.
* **Top-to-bottom evaluation**: Rules are evaluated sequentially from top to bottom. The **first** rule whose pattern matches the destination executes, and evaluation stops immediately.
* **Rule priority**: Reorder rules in the Control Panel by dragging them. Rules placed higher in the list hold higher evaluation priority. Place specific patterns (e.g., `^1[0-9]{2}$` for 3-digit extensions) above catch-all patterns (`.*`).

### Testing your routing rules

You can verify routing configurations directly in the Control Panel without placing external calls:

* **Rule checker**: Click **Testing tools** in the top navigation bar and select **Rule checker**. Enter a target phone number or username and click **Test** to preview which rule and scenario will trigger.
* **Integrated softphone**: Access the built-in browser softphone under **Testing tools** → **Softphone**. Authenticate with an application user to place live test calls directly into your application scenarios.

### Passing custom data to rules

When launching scenarios via the Management API, use the `script_custom_data` parameter to pass JSON payloads or custom strings directly to `VoxEngine.customData()`. For manual launches in the Control Panel, enter your payload in the **Custom data** input field.

---

## Buy a phone number

Phone numbers connect your cloud applications directly to the public switched telephone network (PSTN), enabling communication with mobile and landline phones worldwide.

### Do you need a phone number?

Phone numbers are required only when bridging calls between the public telecom network and your Voximplant application:

* **You need a phone number if**:
  * Customers dial in from regular mobile or landline phones to reach your scenarios, IVR menus, or Voice AI assistants.
  * You make outbound calls to external phone numbers from a scenario and need a verified, compliant **Caller ID**.
* **You do not need a phone number if**:
  * Your application supports only in-app communications (such as WebRTC calling between Web, iOS, Android, React Native, or Flutter SDK clients). App-to-app and internal conference calling operate entirely over IP without phone numbers.

### Real numbers vs. test numbers

Voximplant offers two types of numbers:

* **Real numbers**: Commercial virtual numbers (local geographic, mobile, or national toll-free) across 60+ countries. Real numbers accept direct incoming calls from any phone network and can be used as outbound Caller IDs.
* **Test numbers**: Free sandboxed numbers designed for development and testing. To reach a test number, callers dial a regional Voximplant access number and enter the test number as an extension.

<Warning title="Test number restrictions">
Test numbers cannot be used as outbound Caller IDs and are subject to platform limits: a maximum of **100 calls per day** and **3 calls per minute**. For live production deployments, always use real numbers.
</Warning>

### How to buy a phone number

<Steps>
  <Step title="Open Numbers">
    Log in to the [Control Panel](https://manage.voximplant.com) and select **Numbers** in the main navigation menu.
  </Step>
  <Step title="Select number category">
    In the top-left corner, click **Buy phone number** (or the **+** icon). Choose between **Real** and **Test** numbers.
  </Step>
  <Step title="Filter regions and types">
    Filter by **Country**, **Phone category** (Local, Mobile, or Toll-free), and **Region/City**.
  </Step>
  <Step title="Review fees and regulations">
    Review the one-time setup fee, monthly subscription cost, and any local regulatory requirements (KYC).
  </Step>
  <Step title="Purchase number">
    Select your preferred number from the available list and click **Buy**.
  </Step>
</Steps>

<Info title="Telecom regulations and verification (KYC)">
Depending on the country, local telecom regulations may require identity verification or proof of a local address before a number is activated. If verification is required, you will be prompted to submit the necessary documents in the Control Panel after purchase. If a country or city is not available for self-service purchase, contact [support](/help/support) to reserve numbers through our carrier team.
</Info>

### Attach a phone number to an application

Purchasing a number reserves it on your account, but it will not accept calls until it is linked to an application and assigned to a routing rule.

<Steps>
  <Step title="Open application numbers">
    In the Control Panel, navigate to **Applications**, open your project, and select the **Numbers** tab.
  </Step>
  <Step title="Attach the number">
    Click **Attach number** and select your purchased number from the list.
  </Step>
  <Step title="Assign routing rule">
    Under **Routing rule**, choose which routing rule should process incoming calls to this number (you can also bind it later under the application's **Routing** tab).
  </Step>
  <Step title="Confirm attachment">
    Click **Attach**. Incoming calls to this phone number will now trigger the scenario assigned to your routing rule.
  </Step>
</Steps>

---

## Create users

Users represent identity and authorization credentials within an application. They provide the credentials that client applications (Web, iOS, Android, React Native, and Flutter) or SIP endpoints use to authenticate, place calls, receive calls, and send messages.

### Do you need to create users?

Users are required only when your application authenticates client endpoints directly:

* **You need users if**:
  * You build in-app voice, video, or conferencing experiences using client SDKs (WebRTC).
  * You allow users to call each other directly by username or join shared rooms.
  * You register third-party SIP hardware or softphones to your application.
  * You use instant messaging or manage Monthly Active User (MAU) quotas.
* **You do not need users if**:
  * Your application interacts exclusively with the public telephone network (PSTN). For example, if you rent a phone number that runs an automated IVR, or your backend triggers automated outbound calls to mobile phones via the Management API, no user entities are needed.

### User credentials structure

Every Voximplant user belongs to a specific application and account. When authenticating an SDK or SIP client, the fully qualified username format is:

```text
username@appname.accountname.voximplant.com
```

* **`username`**: The individual user's login identifier (e.g., `alice` or `agent_101`).
* **`appname`**: The name of the Voximplant application where the user was created.
* **`accountname`**: Your Voximplant account name.

### How to create a user in the Control Panel

<Steps>
  <Step title="Open Users tab">
    Open your application in the [Control Panel](https://manage.voximplant.com) and select the **Users** tab from the sidebar.
  </Step>
  <Step title="Create user">
    Click **Create user** (or the **+** icon).
  </Step>
  <Step title="Fill user details">
    Configure the user fields:
    * **Username**: A unique identifier within this application (alphanumeric, hyphens, and underscores).
    * **Password**: The password the client supplies during authentication.
    * **Display name**: An optional human-readable name (e.g., `Alice Smith`).
    * **Active**: Keep this enabled so the user can log in. Inactive users cannot authenticate or receive calls.
    * **Separate balance** (optional): Enable if this user should draw from a dedicated balance pool instead of the parent account balance.
  </Step>
  <Step title="Save user">
    Click **Create** (or check **Create another** to continue adding users).
  </Step>
</Steps>

<Info title="Programmatic user provisioning">
If your application manages a dynamic user base, do not create users manually. Use the [AddUser](/reference/management-api/reference/users/add-user) Management API method from your backend to automatically provision users when they register in your product.
</Info>

---

## Frequently asked questions

### Applications and scenarios

**Q**: **I have several modules imported in my scenario. Do I need to re-import them in other scenarios?**  
**A**: No. If multiple scenarios are bound to the same routing rule, they share a single JavaScript execution context. Importing a module once in any scenario makes it available to all other scenarios assigned to that rule.

**Q**: **Should I create a separate scenario for each call type, or combine them into one?**  
**A**: For most projects, starting with a single scenario that handles both incoming and outgoing logic is the best practice. You can split logic into multiple scenarios as your requirements expand (for example, separating incoming IVR routing from outbound queue dispatchers).

### Routing rules

**Q**: **Can I execute a scenario without a routing rule?**  
**A**: No. Every scenario execution — whether incoming, outgoing, or API-triggered — requires a routing rule to provide an execution context.

**Q**: **Do pattern filters apply to outgoing calls?**  
**A**: No. The regex pattern filters incoming call destinations. For programmatic outgoing calls triggered via the Management API, you specify the routing rule or scenario directly.

**Q**: **What happens if a destination matches multiple rules?**  
**A**: Only the first matching rule executes. Rules are evaluated from top to bottom; once a match is found, evaluation stops.

**Q**: **How can I separate rules for incoming and outgoing calls?**  
**A**: Create a rule for incoming calls with your phone numbers or a matching pattern (e.g., `.*`) at the top of your list. Place your outgoing or API-triggered rules below it, and invoke those rules directly by name or ID using the Management API.

### Phone numbers

**Q**: **I purchased a phone number, but incoming callers always hear a busy tone. Why?**  
**A**: This usually means the number is not attached to an application, or it is not assigned to an active routing rule. Ensure the number is linked under your application's **Numbers** tab and attached to a rule in the **Routing** tab.

**Q**: **Can I forward incoming calls from a landline number to a mobile phone?**  
**A**: Yes. Rent a phone number, attach it to your application, and use a simple VoxEngine scenario that answers the incoming call and uses `VoxEngine.callPSTN()` and `VoxEngine.sendMediaBetween()` to bridge the caller to your mobile destination.

**Q**: **How does recurring billing work for phone numbers?**  
**A**: Phone numbers incur a one-time setup fee upon purchase and a recurring monthly subscription fee reserved on the purchase anniversary date. For detailed billing and cancellation rules, refer to [How billing works](/overview/billing).

### Users

**Q**: **What is the difference between an account user and an application user?**  
**A**: An **account user** is a team member who logs in to the Voximplant Control Panel to manage applications, billing, and settings. An **application user** is an end user identity that connects through client SDKs or SIP softphones to place and receive calls.

**Q**: **What happens when a user is marked inactive?**  
**A**: Inactive users cannot log in via SDKs or SIP clients. Any active sessions for that user will fail to authenticate until the active flag is restored.

**Q**: **Can an SDK client call another user directly?**  
**A**: Yes. Once authenticated, an SDK user can place a call to another application user using call methods like `client.call('bob')`. This generates a call leg into your scenario, which you can then bridge to the destination user using `VoxEngine.callUser()`.