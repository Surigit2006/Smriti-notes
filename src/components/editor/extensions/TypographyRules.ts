import { Extension, InputRule, textInputRule } from "@tiptap/core";

const REPLACEMENTS: Array<{ find: RegExp; replace: string }> = [
  { find: /(?:^|\s)(--)$/, replace: "—" },
  { find: /(?:^|\s)(->)$/, replace: "→" },
  { find: /(?:^|\s)(<-)$/, replace: "←" },
  { find: /(?:^|\s)(=>)$/, replace: "⇒" },
  { find: /(?:^|\s)(!=)$/, replace: "≠" },
  { find: /(?:^|\s)(\+-)$/, replace: "±" },
  { find: /(\.\.\.)$/, replace: "…" },
  { find: /(\(c\))$/i, replace: "©" },
  { find: /(\(tm\))$/i, replace: "™" },
  { find: /(?:^|\s)(1\/2)$/, replace: "½" },
];

export const TypographyRules = Extension.create({
  name: "typographyRules",

  addInputRules() {
    return REPLACEMENTS.map(({ find, replace }) => {
      const baseRule = textInputRule({ find, replace });
      return new InputRule({
        find,
        handler: (props) => {
          const { $from } = props.state.selection;
          if ($from.parent.type.spec.code) return null;
          if ($from.marks().some((m) => m.type.spec.code)) return null;
          return baseRule.handler(props);
        },
      });
    });
  },
});
