Exporting recipe cards
######################

A recipe can be saved as a printable 6 × 4 inch card, either as an image or as a layered Photoshop file, or as a full Letter page in PDF. Click the download icon at the top of the recipe view and choose a format, or use one of these commands:

* "Export recipe card (PNG)"
* "Export recipe card as Photoshop file (PSD)"
* "Export recipe as full page (PDF)"
* "Print recipe cards, 2 per page (PDF)"
* "Print recipe cards double-sided, 2 per page (PDF)"

The export shows the recipe as it is on screen, so scale the servings or change the units first if you want the export to show them.

Card design
===========

The look of exported cards is set under **Card design** in the plugin settings, and applies to PNG and PSD exports and print sheets. Start from a preset or a saved design, then change any part; the list shows "Custom (unsaved)" once the design no longer matches one.

A preview under the preset shows the cards the design makes, and updates as you change it. It uses the recipe open in a recipe view, or a sample recipe if none is open, and shows the first two cards. It stays in view while you scroll through the controls.

Presets
-------

* **Classic**: the ornamented title line and ingredients divider described below.
* **Plain (no lines)**: the same type and columns on plain white, with no lines or ornaments.
* **Plain (with lines)**: as plain, with a straight line under the title and a straight line between the ingredients and the directions.
* **Mom's style**: a handwritten ruled index card, after Mom's Bacardi Rum Cake card: green rules and the scan of the blueberries from her printed cards in the top left, the title in capitals on a rule beside it, and blue ink in the Swanky and Moo Moo handwriting font.

Choosing a preset keeps the accent image path and installed font name you've already set.

Saved designs
-------------

To keep a design, click the save icon beside the design list and give it a name. Saved designs are listed under the presets, and choosing one restores everything about it, including its accent image. Saving under a name that's already used replaces that design, so to update a saved design, choose it, change it, and save it again under the same name. The bin icon, shown while a saved design is chosen, deletes it from the list; the cards keep using the design until you choose another.

Controls
--------

**Layout**
   *Two columns* puts the ingredients on the left and the directions on the right (see `Card layout`_). *Index card* writes one column on ruled lines, as Mom's cards do: subheadings in capitals and underlined with their ingredients indented below, steps written out without numbers, and notes under "NOTE:". The ingredients go on the front and the directions on the back, unless the whole recipe fits on the front, and short ingredients are paired up side by side, starting with the last group, when that keeps them all on the front. Later cards have no title or accent and are ruled nearly to the top. The rules, the title rule and the berries are placed as on Mom's printed cards, and the back's rules sit a little further right, as the binder edge is on the other side.

**Font**
   Adamina (serif), Swanky and Moo Moo (handwriting), or a font installed on your computer, by name, and its colour. An installed font isn't bundled, so Photoshop needs it too to keep it in PSD text layers.

**Text size** and **Title size**
   The size of the ingredients, directions and notes, and of the title, from 50% to 200% of the layout's own. Drag the slider in steps of 5%, or type any whole percentage in the box beside it. Lines are spaced to match the text (on an index card the rules move apart with it), so larger text may need more cards. A title too long for the card is still made smaller to fit. The reset button resets it to 100%.

**Title divider**
   The template's ornament, a solid, dashed, dotted or double line, or none, and its colour.

**Ingredients divider**
   The same choices, between the ingredients and the directions. On an index card it's a line across the blank row between the ingredients and the directions, when they share a card; an ornament is drawn there as a solid line.

**Text lines**
   Ruled lines under every line of text, solid, dashed, dotted or double, or none, and their colour.

**Corner accent**
   A picture in one corner of the first card: the blueberries from Mom's printed cards, either the full-resolution scan of them (in their printed colours) or drawn (traced from the scan, with the berries in the accent colour), a flourish from the template's ornament, an image from your vault, or none; which corner; and the colour of the drawn accents (the scan and an image keep their own colours). For an image, set **Accent image** to its vault path; a PNG with a transparent background, such as art cut out of a photo of a card, works best. If it can't be loaded, the card gets the blueberries instead.

   The text makes room for the accent. On a two-column card, an accent at the top moves the title (and its divider) beside it, and one at the bottom ends the column above it. On an index card, an accent at the top puts the title on a rule beside it and starts the writing below it, as on Mom's card, and one at the bottom ends the front card's rules above it.

Card layout
===========

This section describes the two-column layout.

Cards are 7200 × 4800 pixels at 1200 PPI. The title sits at the top above a decorative rule, the ingredients are listed down the left, and the directions are numbered on the right, separated by a vertical divider that moves to fit the longest ingredient.

* Subheadings within the ingredients or directions, such as ``### Filling``, are kept, followed by a colon.
* Anything under a ``Notes`` or ``Tips`` heading goes in a "Note:" block at the foot of the directions, or under the ingredients if the directions fill their column.
* Text before the first heading, images and other headings such as ``## Ingredients`` are left out.
* Unicode fractions are written out as ``1 1/2``, to match the card font.

When a recipe doesn't fit on one card, it continues on a second card titled "(cont.)", and so on. Directions that move to a card with no ingredients use the card's full width.

Full page (PDF)
===============

The full-page export is laid out like the recipe view, on US Letter (8.5 × 11 inch) pages:

* The recipe photo, the title and the properties line (the same properties the view shows, so hidden ones stay hidden) at the top.
* The ingredients column on the left and the directions on the right, with every heading, introduction and note as the view shows them. When a recipe has only one column, it uses the full width.
* A long recipe continues on further pages titled "(cont.)", with page numbers at the foot.

The text is real PDF text, so it can be selected, copied and searched. It is set in Helvetica, one of the fonts every PDF reader has built in, in dark grey whatever the theme, so it prints well; property names take the accent colour of your Obsidian theme, as in the view. Accented letters, ``½``, ``¼``, ``¾`` and ``°`` print as they are; other fractions are written out (``⅓`` becomes ``1/3``), and characters Helvetica lacks, such as emoji, print as ``?``. Images in the body of the note are left out.

Printing cards
==============

The print options save the recipe's cards, in the current card design, as a US Letter PDF with two cards to a page and crop marks at their corners, then open it in your PDF viewer so you can print it. Print at **actual size** (not "fit to page") so the cards come out at exactly 6 × 4 inches, then cut along the crop marks.

* **Print cards** puts the cards two to a page in order.
* **Print cards double-sided** puts every second card on the back of the one before it: the first card's front, with the second card (the "(cont.)" card, or an index card's directions) behind it. Print on both sides, **flipping on the long edge** (most printers' default for portrait pages). The cards are centred across the page, so each back lands behind its front.


Cards are saved to the folder set in **Export folder** in the plugin settings (``Exports`` by default), named after the note: ``Apple Crisp.png``, then ``Apple Crisp 2.png`` for a second card, ``Apple Crisp.pdf`` for a full page, or ``Apple Crisp (print).pdf`` and ``Apple Crisp (print, double-sided).pdf`` for print sheets. Exporting again replaces the earlier files.

The PSD has the same layers as a card made by hand: a white background, then whichever of "Text Lines", "Title Line", "Ingredients Divider" and "Corner Accent" the design has, and text layers for the title, ingredients, directions and notes (one "Recipe" layer on an index card). Ornaments are editable vector shapes; lines and accents are pixel layers. When you open it, Photoshop asks to update the text layers; choose **Update**. Install the card's font first so the text keeps it: `Adamina <https://fonts.google.com/specimen/Adamina>`_ or `Swanky and Moo Moo <https://fonts.google.com/specimen/Swanky+and+Moo+Moo>`_. On an index card, headings are underlined with Photoshop's underline, so after an update it looks a little different from the inked line in the exported image.
