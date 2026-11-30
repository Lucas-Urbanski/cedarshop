import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cedar Driver | Offline",
};

export default function DriverOfflinePage() {
  return (
    <main
      style={{
        position: "fixed",
        inset: 0,
        display: "grid",
        alignContent: "center",
        boxSizing: "border-box",
        width: "100%",
        maxWidth: 484,
        margin: "0 auto",
        padding: 32,
        overflowY: "auto",
        background: "#102b25",
        color: "#f5f4ef",
        font: "16px system-ui, sans-serif",
      }}
    >
      <small style={{ letterSpacing: "0.15em", color: "#d6b66f" }}>
        THE CEDAR SHOP · DRIVER
      </small>
      <h1 style={{ margin: "0.67em 0", fontSize: 38, lineHeight: 1.1 }}>
        You&apos;re offline.
      </h1>

      <p style={{ margin: "1em 0", color: "#c8d3cc", lineHeight: 1.7 }}>
        Reconnect to load your route. Delivery status changes and proof
        photos are saved once you have a connection.
      </p>

      <form action="/driver/dashboard" method="get" style={{ marginTop: 8 }}>
        <button
          type="submit"
          style={{
            border: 0,
            borderRadius: 6,
            padding: "15px 24px",
            background: "#d6b66f",
            color: "#102b25",
            cursor: "pointer",
            font: "inherit",
            fontWeight: 650,
          }}
        >
          Try again
        </button>
      </form>
    </main>
  );
}
