// The person's own things: time (clock in, breaks, history), leave, payslips, commission, expense claims, and signing out.
import { useState } from "react";
import { View } from "react-native";
import type { Me as MeData } from "../api";
import { Button, Chips, H, Muted } from "../ui";
import Leave from "./Leave";
import { Commissions, Expenses, Payslips } from "./Money";
import Time from "./Time";

type Part = "time" | "leave" | "pay" | "commission" | "expenses" | "account";

export default function Me({ me, onSignOut, start }: { me: MeData["user"]; onSignOut: () => void; start?: Part }) {
  const parts: [Part, string][] = [
    ...(me.can.attendance ? [["time", "Time"] as [Part, string]] : []),
    ...(me.can.leave ? [["leave", "Leave"] as [Part, string]] : []),
    ...(me.can.payslips ? [["pay", "Payslips"] as [Part, string]] : []),
    ...(me.can.commissions ? [["commission", "Commission"] as [Part, string]] : []),
    ...(me.can.expenses ? [["expenses", "Expenses"] as [Part, string]] : []),
    ["account", "Account"],
  ];
  const [part, setPart] = useState<Part>(start && parts.some(([k]) => k === start) ? start : parts[0][0]);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
        <H>Me</H>
        <Chips items={parts} value={part} onChange={setPart} />
      </View>
      {part === "time" && <Time />}
      {part === "leave" && <Leave />}
      {part === "pay" && <Payslips />}
      {part === "commission" && <Commissions />}
      {part === "expenses" && <Expenses />}
      {part === "account" && (
        <View style={{ padding: 16, gap: 10 }}>
          <Muted>{me.name}</Muted>
          <Muted>{[me.email, me.phone].filter(Boolean).join(" · ")}</Muted>
          <Muted>{me.roles.join(", ") || "Staff"}</Muted>
          <Muted>Change your password, two-step verification and profile on the website.</Muted>
          <Button title="Sign out" kind="ghost" onPress={onSignOut} />
        </View>
      )}
    </View>
  );
}
