Exporting recipe cards
######################

A recipe can be saved as a printable 6 × 4 inch card, either as an image or as a layered Photoshop file, or as a full Letter page in PDF. Click the download icon at the top of the recipe view and choose a format, or use one of these commands:

* "Export recipe card as image (PNG)"
* "Export recipe card as Photoshop file (PSD)"
* "Export recipe as full page (PDF)"

The export shows the recipe as it is on screen, so scale the servings or change the units first if you want the export to show them.

Card layout
===========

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

The text is real PDF text, so it can be selected, copied and searched. It is set in Helvetica, one of the fonts every PDF reader has built in, in dark grey whatever the theme, so it prints well. Accented letters, ``½``, ``¼``, ``¾`` and ``°`` print as they are; other fractions are written out (``⅓`` becomes ``1/3``), and characters Helvetica lacks, such as emoji, print as ``?``. Images in the body of the note are left out.

Files
=====

Cards are saved to the folder set in **Export folder** in the plugin settings (``Recipe card exports`` by default), named after the note: ``Apple Crisp.png``, then ``Apple Crisp 2.png`` for a second card, or ``Apple Crisp.pdf`` for a full page. Exporting again replaces the earlier files.

The PSD has the same layers as a card made by hand: a white background, the "Title Line" and "Ingredients Divider" groups of vector shapes, and text layers for the title, ingredients, directions and notes, set in Adamina. When you open it, Photoshop asks to update the text layers; choose **Update**. Install `Adamina <https://fonts.google.com/specimen/Adamina>`_ first so the text keeps its font.
