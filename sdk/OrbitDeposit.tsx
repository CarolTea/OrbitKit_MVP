import React from "react";
export function OrbitDeposit({
  origin,
  sessionId,
}: {
  origin: string;
  sessionId: string;
}) {
  return (
    <iframe
      title="OrbitKit deposit"
      width="100%"
      height={620}
      style={{ border: 0 }}
      src={new URL("/?pay=" + encodeURIComponent(sessionId), origin).href}
    />
  );
}
