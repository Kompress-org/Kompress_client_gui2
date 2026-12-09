export const applicationErrorEvent = "kompress:application-error";

export type ApplicationError = {
  title?: string;
  message: string;
};

export function showErrorDialog(message: string, title?: string) {
  window.dispatchEvent(new CustomEvent<ApplicationError>(applicationErrorEvent, {
    detail: { title, message },
  }));
}
