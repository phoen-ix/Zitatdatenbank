import type { SubmitFunction } from '$app/forms';

/** True once the page's scripts run. A control that only works with them (a confirmation, copy, save)
 * is `disabled` until then: a click before that must do nothing, not the unconfirmed thing. */
export const live = $state({ on: false });

/** For `use:enhance`, on every form of the admin pages. Asks first when the button that sent the form has
 * a `data-confirm` text. And once the action went through, the form is empty again: its answer is a
 * redirect back to the page, where SvelteKit alone would leave the name just added, the ticks, the file. */
export const sending: SubmitFunction = ({ submitter, cancel, formElement }) => {
  const question = submitter?.dataset.confirm;
  if (question && !confirm(question)) {
    cancel();
    return;
  }
  return async ({ result, update }) => {
    if (result.type === 'redirect') HTMLFormElement.prototype.reset.call(formElement); // a field may be named "reset"
    await update();
  };
};
