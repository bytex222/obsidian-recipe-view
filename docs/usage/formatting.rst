Formatting your recipes
=======================

.. image:: /_static/interactive.gif

The plugin is designed to not enforce any kind of strict format on your recipe notes, and should handle lots of different methods gracefully. That said, certain features of the recipe card are enabled for parts of your recipe based on its formatting. A suggested standard format to work best with this plugin is displayed below, or otherwise read on to see what the specifc formatting requirements are for each feature.

.. code-block:: markdown

  ![[thumbnail.jpg]]

  Any preamble can go here.

  ## Ingredients
  **Section 1**
  - bulleted lists
  - quantities at the start, e.g.:
  - 180 grams butter
  - 3 eggs

  **Another section**
  - Feel free to split your ingredients up
  - and add notes underneath
  - You don't need any bold headings if you don't want
  - 15 of [[Another recipe]], pre-made

  ## Directions
  1. Numbered lists
  2. Feel free to include any markdown you like in your steps
  3. You can also split these up in sections, with bold or level 3+ headings

  ## Notes
  Anything else you want can go here.

  ## Nutrition
  Common when recipes are downloaded from the web


Feel free to adapt the suggested format however you like, and if there's a certain style you prefer that does not work well with the plugin currently, `create an issue <https://github.com/lachholden/obsidian-recipe-view/issues/new>`_ with an example recipe.


Side column sections
********************
Four settings under *Recipe parsing* decide what happens to a section based on its heading. Each is a case-insensitive regular expression, and a blank one matches nothing:

* **Ingredient headings** (default ``Ingredients|Nutrition``): lists become checkable ingredient lists.
* **Step headings** (default ``Directions|Instructions|Method|Steps|Preparation``): lists become selectable step lists.
* **Left column headings** (default ``Ingredients|Nutrition``): the section goes in the left column.
* **Right column headings** (default ``Directions|Instructions|Method|Steps|Preparation|Notes``): the section goes in the right column.

How a section displays and where it goes are matched separately, so a heading can match one of each. A heading's rules last until the next heading of the same or a higher level, and subheadings inherit anything they don't match themselves. If there is nothing to show in one of the columns, or the card is narrow, the recipe is displayed in a single column.

Uncategorized content
*********************
Content that no heading rule applies to is controlled by two groups of settings, each with a display and a column option: *Content before any heading* and *Content under other headings*.

For display, *Detect from list type* shows bulleted lists as ingredients and numbered lists as steps, and *Plain content* leaves lists as they are written. For column, *Automatic* puts ingredients on the left and everything else on the right.

By default, lists before any heading are detected from their list type (excluding a H1 heading if the H1-as-titles option is enabled), and lists under other headings are plain content.

Checkable ingredient lists
**************************
Lists shown as ingredients can be checked off – just click items to cross them out.

After focusing an ingredient (e.g. by clicking, tabbing) you can also use Tab and Shift+Tab to change the highlighted ingredient and Space to toggle crossing it out.

Click or tab elsewhere to stop highlighting the last-changed ingredient.

Selectable step lists
*********************
Lists shown as steps let you click on a step to highlight it. Click a different step to move the highlight. Only a single step can be highlighted at a time in a whole recipe.

After focusing a step (e.g. by clicking, tabbing) you can also use the arrow keys to move the selected step.

Recipe details and thumbnail
****************************
Properties defined on the recipe will be displayed below the title.

Property names are matched ignoring capitalisation and any spaces, dashes or underscores, so ``serving-type``, ``serving_type``, ``Serving Type`` and ``ServingType`` are treated the same. Tags are displayed as plain title-cased words separated by spaces with no ``#``, so ``word1-word2-word3`` and ``Word1Word2Word3`` both display as ``Word1 Word2 Word3``. The configured recipe tag and hidden tags are matched with the same flexible rules.

If an ``image`` property is set (a local path, ``[[wikilink]]``, or URL), it is used as the thumbnail and any image in the note body is left untouched. Otherwise, the first image in your note that is not under a heading is pulled out as a thumbnail.

Split steps
***********

If you want to display ingredients alongside their corresponding steps, use horizontal rules (i.e. either ``---`` or ``***``) to separate out the sections. The above formatting rules will be applied to each section independently. An example of this is shown below:

.. image:: /_static/split_steps.png

.. code-block:: markdown

    ![[The Best Chewy Chocolate Chip Cookies.png|200]]

    - 100 g granulated sugar
    - 165 g brown sugar
    - 1 teaspoon salt
    - 115 g unsalted butter, melted

    In a large bowl, whisk together the sugars, salt, and butter until a paste forms with no lumps.

    ---
    - 1 egg
    - 1 teaspoon vanilla extract

    Whisk in the egg and vanilla, beating until light ribbons fall off the whisk and remain for a short while before falling back into the mixture.

    ---
    - 155 g all-purpose flour
    - ½ teaspoon bicarb soda

    Sift in the flour and baking soda, then fold the mixture with a spatula (==Be careful not to overmix==, which would cause the gluten in the flour to toughen resulting in cakier cookies).

    ---
    - 110 g milk or semi-sweet chocolate chunks
    - 110 g dark chocolate chunk
        - or your preference of chocolate

    Fold in the chocolate chunks, then chill the dough for *at least* 30 minutes. For a more intense toffee-like flavor and deeper color, chill the dough overnight. The longer the dough rests, the more complex its flavor will be.

    ---