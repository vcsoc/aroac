import { useEffect, useRef } from "react";

export function ContactSnapshot({ row, close }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      className="qso-details"
      aria-label="Contact snapshot"
      ref={ref}
      onClose={close}
    >
      <div className="log-summary">
        <h2>{row.callsign}</h2>
        <button onClick={close}>Close</button>
      </div>
      <p>
        {row.created.slice(0, 16).replace("T", " ")} UTC · {row.frequency} MHz ·{" "}
        {row.mode}
      </p>
      {row.notes && <p>{row.notes}</p>}
      <div className="snapshot-grid">
        {Object.entries({
          contact: "Contact",
          listing: "HamDB directory",
          station: "My station",
          remote: "Their station",
        }).map(([key, title]) => (
          <section key={key}>
            <h3>{title}</h3>
            <dl>
              {Object.entries(row.snapshot[key]).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value || "Unknown"}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <small>
        Directory data is current at lookup, not verified operating information.
        Distance, bearing and hourly Open-Meteo weather are estimates at grid
        centres, not station measurements.
      </small>
    </dialog>
  );
}
