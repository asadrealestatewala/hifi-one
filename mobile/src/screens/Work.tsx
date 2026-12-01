// The Work tab: the team sections a person's role gives them. One section shows directly; several (Super Admin, the COO) get a
// switcher at the top. Each section's server routes check their own permission again.
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { Me, Section } from "../api";
import { SECTION_INFO } from "../sections";
import { C } from "../ui";
import Field from "./Field";
import Hr from "./Hr";
import Sales from "./Sales";
import Team from "./Team";
import Content from "./Content";
import Finance from "./Finance";
import Owner from "./Owner";
import Partners from "./Partners";
import Projects from "./Projects";

export default function Work({ me, sections, section, onSection, openApprovals }: { me: Me["user"]; sections: Section[]; section: Section; onSection: (s: Section) => void; openApprovals: () => void }) {
  const current = sections.includes(section) ? section : sections[0];
  return (
    <View style={{ flex: 1 }}>
      {sections.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" style={{ flexGrow: 0, borderBottomWidth: 1, borderColor: C.border, backgroundColor: C.surface }} contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 8, gap: 8 }}>
          {sections.map((s) => (
            <Pressable key={s} accessibilityRole="tab" accessibilityState={{ selected: s === current }} onPress={() => onSection(s)} style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 99, backgroundColor: s === current ? C.navy : C.hover }}>
              <Text style={{ color: s === current ? "#fff" : C.fg, fontWeight: "600", fontSize: 13 }}>{SECTION_INFO[s].label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <View style={{ flex: 1 }} key={current}>
        {current === "owner" && <Owner />}
        {current === "sales" && <Sales can={me.can} />}
        {current === "field" && <Field can={me.can} />}
        {current === "hr" && <Hr can={me.can} />}
        {current === "team" && <Team openApprovals={openApprovals} />}
        {current === "projects" && <Projects can={me.can} />}
        {current === "content" && <Content />}
        {current === "finance" && <Finance />}
        {current === "partners" && <Partners />}
      </View>
    </View>
  );
}
