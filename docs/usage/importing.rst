Importing recipes from the web
##############################

A recipe on a web page can be saved as a recipe note. Click the globe icon in the ribbon, or run the command "Import recipe from a web page", then paste the page's address and press **Import**. The new note opens straight away.

How it works
============

Most recipe sites publish each recipe in a standard machine-readable form (schema.org Recipe data) alongside the page, for search engines. The import reads that, not the page layout, so it works on most large recipe sites and blogs without needing to know each site. Pages that don't publish it can't be imported, and some sites refuse requests that don't come from a web browser.

The note
========

The note is named after the recipe and saved in the folder set in **Import folder** in the plugin settings (``Imported recipes`` by default). If a note with that name exists, the new one gets a number, such as ``Banana Bread 2``.

It is written in the plugin's recipe format:

* The servings, and what they count if not plain servings (``24 cookies`` gives ``serving-type: Cookies``), so the recipe scales.
* ``units:``, guessed from the ingredients: ``metric`` for grams and millilitres, ``imperial_us`` for cups, ounces and pounds, or ``mixed`` for both. Check it, because unit conversion depends on it.
* ``source`` (the page address), and the author, times, category and cuisine where the site gives them.
* The plugin's recipe tag, so the note opens as a recipe.
* The recipe's photo, downloaded into an ``Images`` folder inside the import folder (``Imported recipes/Images/Banana Bread.jpg``) and embedded at the top of the note, where the card uses it as the thumbnail. If the photo can't be downloaded, the note links to it online with an ``image`` property instead.
* The description, then ``## Ingredients`` as a list and ``## Directions`` as numbered steps. Steps the site groups (such as "For the sauce") get a ``###`` heading each.

Review the note after importing: sites vary in how they write their data, and some put notes or links in the ingredients.
