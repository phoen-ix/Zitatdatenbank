# Demo quotes for the docs tour and the e2e suite

`e2e/docs/seed.ts` imports these into a throwaway stack with `python -m cli import-csv`
(columns `quote,author,category`; the category is a comma-separated tag list) and then runs
`python -m cli cleanup-quotes`, as a first start does. They are a small sample of the app's own data
in `data/data.tar.gz`, as its sources write them, with the language and source a production install
gives them:

| File            | Rows | Source                                                                                                                      | License      | Language | Source field   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------- | ------------ | -------- | -------------- |
| `quotes-de.csv` | 44   | `zitate.sql`, Zitatdatenbank on datenbörse.net (category = its topic; the text as the dump has it, `"text" - author, work`) | CC BY-SA 3.0 | `de`     | Zitatdatenbank |
| `quotes-en.csv` | 59   | `quotes.csv`, Quotes 500K on Kaggle (a few common topic tags kept)                                                          | CC0          | `en`     | Kaggle         |

Keep the whole set under 200 rows. The tour looks up some rows by author and opening words
(Oscar Wilde "To live is the rarest thing…", Mark Twain "Good friends, good books…"), and the
screenshots show them.
