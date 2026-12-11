"use client";

import { useState } from "react";

import { HowItWorks, type ExplainerStep } from "@/components/explainer";
import { ChoiceGrid } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { PageHeader } from "@/components/page-header";
import { BrowserVoice } from "@/components/voice/browser-voice";
import { VapiPanel } from "@/components/voice/vapi-panel";

type Mode = "browser" | "vapi";

const VOICE_STEPS: ExplainerStep[] = [
  {
    hue: "green",
    title: "Your browser listens",
    description:
      "The mic ring moves with your real voice. Your browser turns your speech into text with its own speech service.",
  },
  {
    hue: "green",
    title: "The agent answers",
    description:
      "Your words go to the agent you picked. Its answer streams in, and any tools it uses show up as plain steps.",
  },
  {
    hue: "green",
    title: "Your browser speaks",
    description:
      "The reply is read out loud with your browser's voice. The sentence being spoken is highlighted, and you can stop it any time.",
  },
];

export default function VoicePage() {
  const [mode, setMode] = useState<Mode>("browser");

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        icon={<Icon name="activity" />}
        hue="green"
        title="Voice Agent"
        description="Talk to your agents out loud. Browser voice works right now with no key. Vapi gives phone-quality calls once a key is added."
      />

      <div className="mt-6">
        <ChoiceGrid
          ariaLabel="Voice mode"
          columns={2}
          value={mode}
          onChange={(v) => setMode(v === "vapi" ? "vapi" : "browser")}
          options={[
            {
              value: "browser",
              title: "Browser voice (free, works now)",
              description: "Your browser listens and speaks. No key needed.",
              icon: "mic",
              hue: "green",
            },
            {
              value: "vapi",
              title: "Vapi (phone quality, needs a key)",
              description: "A live call through Vapi, if a key is set on the server.",
              icon: "plug",
              hue: "blue",
            },
          ]}
        />
      </div>

      {mode === "browser" ? <BrowserVoice /> : <VapiPanel />}

      <HowItWorks title="How voice mode works" className="mt-6" delay={80} steps={VOICE_STEPS} hue="green" />
    </main>
  );
}
