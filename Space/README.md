# Sidereal · Earth Sky Atlas

Drag the wallpaper ZIP into the Lively library, then select **Sidereal — Earth Sky Atlas**. For a standalone preview, open `index.html` in Edge or Chrome. All imagery, fonts, and astronomy calculations are included.

## Explore the sky

- Drag the sky to turn. Click anywhere on the bottom zoom slider or drag its thumb. The **+** and **−** buttons step through magnifications, and clicking the number resets the view. The standalone browser preview also supports wheel zoom. [Lively's desktop wheel behavior](https://github.com/lively-community/lively/issues/3042)
- Point at a star, a marker, or its label to see a field note, distance, and live altitude. Fainter stars stay selectable as small dots. Point at a constellation line or its diamond marker to see the figure’s angular span and its marker’s altitude. Move onto the card to read it, or move away to dismiss it. The Milky Way marker shows the distance to the galactic center.
- Click or tap the marker to keep the card open as the sky moves. Click another marker to switch, or dismiss the card with **×**, **Esc**, or a click on empty sky. Choose **Look closer** for the illustrated close-up or **Locate** to follow a visible object. Dragging the sky releases tracking.
- Open **Object catalog** to browse all 990 entries by type or search by name, constellation, or designation. Try **Big Dipper**, **Alpha Centauri**, **M 42**, or **Sombrero**. Choose an entry to open its card, then **Look closer** to inspect it. Pan and zoom a research photograph or a north-up constellation chart, or rotate a globe. Touchscreens also support pinch zoom. **Back to sky** returns to Earth.
- The 88 constellation charts connect 757 distinct selectable guide stars. Each chart labels its brightest guides and reveals more names as you zoom. Figure span is the largest angle between two stars in the drawing. Stars in a constellation can lie at very different distances from Earth.
- An object below your horizon remains available in the catalog. **Find a viewing time** finds its highest visible sample in the next 24 hours at 15-minute intervals. Objects that stay below your horizon can be explored from another observing site.
- Click the eye for a clear wallpaper view. Click it again to restore the controls. By default the controls also fade after a minute of inactivity and return on pointer movement.

## Time and location

The opening scene is **August 12, 2026 at 10:10 p.m. CDT** in the Chisos Basin at Big Bend National Park. It starts at **60×** speed with the galactic center above the southern mountains. Click the displayed time and choose **Use current time** to synchronize with the clock.

**Season sweep** advances one day per second at a fixed UTC hour and blends the views between consecutive dates. The ordinary clock speeds show Earth's daily rotation. At **10 minutes per second** and **1 hour per second**, the stars, constellation lines and planet markers move together on each rendered frame. Site clocks follow local daylight-saving rules. The date entry uses UTC.

Open **Observing site** at bottom left to see previews of the six landscapes. Choosing a preset frames its landmark at 1× and keeps the same instant in the simulation. Drag to look in any direction. Use the eye button to enjoy the panorama without labels.

| Observing site | View |
| --- | --- |
| Big Bend, Texas | The Chisos Mountains and desert scrub, with a view through the Window toward the west |
| Chicago, Illinois | Downtown towers reflected in Lake Michigan and a lighthouse along the shore |
| Maunakea, Hawaiʻi | Observatory domes and volcanic slopes above the clouds |
| Paranal, Chile | The Very Large Telescope on a high desert ridge |
| Greenwich, England | The park, the London skyline and a path through the trees |
| Sydney, Australia | The Opera House, Harbour Bridge and sailboats in the harbour |

The panoramas are AI illustrations inspired by each site. The sky uses the site's latitude, longitude and elevation. Visibility follows the illustrated skyline, so a star can disappear behind a tower or ridge. For an unobstructed horizon, turn off **Sky settings → Site landscapes**. **Enter coordinates** uses a level horizon and displays the time in UTC.

## Display and input

The sky fills the display, including **3840 × 2160 UHD**. Automatic detail selects the high-resolution sky faces for large displays and closer views. **Sky settings → Sky detail** also offers full detail and a lightweight mode.

Use **Sky settings → Background motion** to control how often Sidereal redraws the sky between interactions. Choose **Eco** for lower GPU use on a laptop. The table shows target rates at 1× zoom, with a 60 fps limit.

| Mode | Real time | 1 minute per second | Fast playback and Season sweep |
| --- | ---: | ---: | ---: |
| Adaptive (default) | 1 fps | 5 fps | Up to 60 fps, or 30 with the controls hidden |
| Eco | 1 fps | 2 fps | Up to 15 fps |
| Smooth | 30 fps | 30 fps | Up to 60 fps |

Adaptive and Eco refresh more often as you zoom in. Eco can make sky motion look less continuous. All three modes keep the selected time speed and image detail. Dragging, zooming and moving to a target wake the renderer immediately. Lively's **Customize → Animation frame limit** caps the rate in every mode. Pausing time stops automatic sky updates. Sidereal also stops rendering when Lively pauses it or the browser hides the page.

**Sky settings → Taskbar clearance** defaults to **Auto-detect**. On the desktop, Sidereal scales the reported work area to the wallpaper and leaves a screen-height-based margin when a bottom taskbar could cover the controls. This also works when Lively reports the whole screen as available. Select a fixed clearance to adjust the spacing on a particular workstation, or **0 px** to place the controls at the screen edge.

All primary actions work with a mouse. Lively's **Settings → Wallpaper → Input** controls desktop mouse forwarding. In a browser, or with Lively keyboard input enabled, the arrow keys turn the view, **+ / −** zoom, **H** toggles the interface, **/** searches the catalog, and **Esc** returns from a panel or close-up.

The sky uses the observer's calculated horizon coordinates. Object studies use enlarged research photographs, mapped globes, and labeled stellar illustrations. Globe lighting, rotation speed and ring tilt are chosen for inspection. Image and data credits are in [CREDITS.md](CREDITS.md).
