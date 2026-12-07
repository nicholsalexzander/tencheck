/** Lines to print when --real-dir/--real-gt were requested but are not both present. */
export function realSkipNotice(realSkipped: string | null | undefined): string[] {
  return realSkipped ? [realSkipped, ""] : [];
}
