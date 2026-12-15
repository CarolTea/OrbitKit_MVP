"use client";
import React from "react";
export function OrbitDeposit({
  origin = "http://127.0.0.1:4173",
  sessionId,
}: {
  origin?: string;
  sessionId: string;
}) {
  return (
    <iframe
      title="OrbitKit deposit"
      width="100%"
      height={760}
      style={{ border: 0 }}
      src={new URL("/?pay=" + encodeURIComponent(sessionId), origin).href}
    />
  );
}
