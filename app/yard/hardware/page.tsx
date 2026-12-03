"use client";

import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useYard } from "@/components/yard/YardProvider";
import { YardHeading } from "@/components/yard/YardUI";

type Ticket = {
  stock: string;
  weight: string;
  time: string;
};

export default function YardHardwarePage() {
  const { data } = useYard();
  const [stockId, setStockId] = useState("");
  const [reading, setReading] = useState("");
  const [error, setError] = useState("");
  const [ticket, setTicket] = useState<Ticket | null>(null);

  function prepareTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const stock = data.inventory.find((item) => item.id === stockId);
    const match = /^(\d+(?:\.\d+)?)\s*(kg|lb)$/i.exec(reading.trim());

    if (
      !stock ||
      !match ||
      !Number.isFinite(Number(match[1])) ||
      Number(match[1]) <= 0
    ) {
      setError("Choose a stock item and enter a positive reading with kg or lb.");
      return;
    }

    setError("");
    setTicket({
      stock: stock.id + " – " + stock.name,
      weight: match[1] + " " + match[2].toLowerCase(),
      time: new Date().toLocaleString(),
    });
  }

  return (
    <>
      <YardHeading
        eyebrow="FLOOR STAFF"
        title="Scale and receipt printer"
        description="Record a gross scale reading and print a yard weight ticket."
      />

      <form
        className="yard-panel yard-form"
        onSubmit={prepareTicket}
        onChange={() => {
          setTicket(null);
          setError("");
        }}
      >
        <label>
          Stock item
          <select
            required
            value={stockId}
            onChange={(event) => setStockId(event.target.value)}
          >
            <option value="">Choose stock</option>

            {data.inventory.map((item) => (
              <option key={item.id} value={item.id}>
                {item.id} – {item.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Gross weight
          <input
            required
            value={reading}
            placeholder="24.60 kg"
            onChange={(event) => setReading(event.target.value)}
          />
        </label>

        <p>
          Click the weight field, then send the reading from the scale or
          type it with its unit.
        </p>

        {error && <p role="alert">{error}</p>}

        <button className="yard-button" type="submit">
          Prepare ticket
        </button>
      </form>

      {ticket && (
        <section className="yard-panel yard-form">
          <h2>Weight ticket</h2>
          <p>
            {ticket.stock} · {ticket.weight} · {ticket.time}
          </p>

          <button
            type="button"
            className="yard-button"
            onClick={() => window.print()}
          >
            Print ticket
          </button>

          {createPortal(
            <article id="yard-print-ticket">
              <h2>The Cedar Shop</h2>
              <p>Yard weight ticket</p>
              <p>{ticket.stock}</p>
              <p>Gross weight: {ticket.weight}</p>
              <p>{ticket.time}</p>
            </article>,
            document.body
          )}
        </section>
      )}
    </>
  );
}