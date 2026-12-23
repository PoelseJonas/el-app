import { createCn } from "cn/config";

/**
 * Joins class names; when two conflict, the last one wins. Use this one, not the `cn` package
 * directly: the package does not know the text styles from src/app/theme.css. It takes e.g.
 * `text-caption` for a colour and drops it when a text colour follows.
 */
export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "figure",
            "figure-small",
            "large-title",
            "title-1",
            "title-2",
            "title-3",
            "headline",
            "body",
            "callout",
            "subheadline",
            "footnote",
            "caption",
          ],
        },
      ],
    },
  },
});
