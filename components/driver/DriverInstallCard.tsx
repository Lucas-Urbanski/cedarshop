"use client";

import { useEffect, useState } from "react";
import { Check, Download, Smartphone } from "lucide-react";

import type { InstallPrompt } from "@/utils/types/types";

export default function DriverInstallCard() {
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setInstalled(window.matchMedia("(display-mode: standalone)").matches);
    });

    const capturePrompt = (event: Event) => {
      event.preventDefault();
      setInstall(event as InstallPrompt);
    };
    const installationFinished = () => {
      setInstalled(true);
      setInstall(null);
    };

    window.addEventListener("beforeinstallprompt", capturePrompt);
    window.addEventListener("appinstalled", installationFinished);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("beforeinstallprompt", capturePrompt);
      window.removeEventListener("appinstalled", installationFinished);
    };
  }, []);

  async function installApp() {
    if (!install) {
      setHelp((current) => !current);
      return;
    }
    try {
      await install.prompt();
      await install.userChoice;
    } catch (error) {
      console.error("Could not start driver app installation.", error);
      setHelp(true);
    } finally {
      setInstall(null);
    }
  }

  if (installed) return null;

  return (
    <section className="driver-install-card" aria-labelledby="driver-install-title">
      <span className="driver-metric-icon" aria-hidden="true">
        <Smartphone size={20} />
      </span>
      <div>
        <p className="driver-eyebrow">CEDAR DRIVER APP</p>
        <h2 id="driver-install-title">Add the route to your home screen</h2>
        <p>
          Open your stops in one tap, full screen, with the camera ready for
          delivery photos.
        </p>
        {help && (
          <p className="driver-install-help">
            iPhone: open this page in Safari, tap Share, then Add to Home
            Screen. Android: open Chrome&apos;s menu and choose Install app.
            Installing needs HTTPS or localhost.
          </p>
        )}
      </div>
      <button type="button" className="driver-complete-button" onClick={installApp}>
        {install ? <Download size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
        {install ? "Install app" : "How to install"}
      </button>
    </section>
  );
}
