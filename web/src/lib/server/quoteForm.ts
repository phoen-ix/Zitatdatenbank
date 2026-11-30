import { fail, redirect, type RequestEvent } from '@sveltejs/kit';

import { backTo, failure, send } from '#lib/server/admin.js';
import { setFlash } from '#lib/server/flash.js';
import { text } from '#lib/server/form.js';

/** What the quote form sends, as the admin typed it (it goes back into the form when the save is refused). */
function read(form: FormData) {
  const language = text(form, 'language');
  return {
    text: text(form, 'text'),
    author: text(form, 'author'),
    citation: text(form, 'citation'),
    language: language === 'en' ? 'en' : 'de',
    tags: text(form, 'tags'),
  };
}

/** Saves the quote form: a new quote (`id` null) or an edit. Refused (no text): the form again, as typed. */
export async function saveQuote(event: RequestEvent, id: number | null) {
  const form = await event.request.formData();
  const values = read(form);
  const tags = values.tags
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
  const sent = await send(event, id === null ? 'POST' : 'PUT', id === null ? '/quotes' : `/quotes/${id}`, {
    json: { text: values.text, author: values.author, citation: values.citation, language: values.language, tags },
  });
  if (!sent.ok) {
    if (sent.status === 404) {
      setFlash(event.cookies, 'error', 'quote_not_found');
      redirect(303, backTo(event, form, '/admin/quotes'));
    }
    return fail(sent.status === 422 ? 422 : 500, { values, flash: failure(sent) });
  }
  setFlash(event.cookies, 'success', 'saved');
  redirect(303, backTo(event, form, '/admin/quotes'));
}
