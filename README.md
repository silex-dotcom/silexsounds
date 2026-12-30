# silexsounds.com

The live song request queue for SILEX on TikTok. Hosted on GitHub Pages.

- `index.html`, `site.css`, `line.js`: the page. It shows what's playing, the line in order and a viewer's own place. No trackers and no cookies. A viewer's username is kept in their own browser only.
- `queue/config.json`: the address and **read-only** token of the small Upstash Redis store that the SILEX Requests app writes to on request nights. Safe to publish because it can only read. When nothing is there, the page says the line is closed.
- `queue/index.html`: the old address, sends people to the front page.
- `accessibility/`: the accessibility statement. Built to follow WCAG 2.2 AA. Before publishing a change, check it with a keyboard, at 200% text, at 320 pixels wide and with an automated checker such as axe.
- `stamp.py`: run it before publishing a change to `site.css` or `line.js`, so phones don't keep an old copy.
- House rules are in `rules/`, the privacy page in `privacy/`.
- `fonts/`: Montserrat, under the Open Font License (`fonts/OFL.txt`).
- `CNAME` points GitHub Pages at silexsounds.com.

The full site that was here before Dec 30, 2026 is on the branch `full-site-2026`.
