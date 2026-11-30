"use client";

import { BooksScreen } from "../../../screens/books/books-screen";
import { TopBar } from "../_frame/top-bar";

// SCR-019 Books の上の帯と中身（DD-01 M01・M44）。上の帯に「Books」と「AI に質問」（A05）を置く。
export function BooksRoute({
  initialListId,
}: {
  initialListId: number | null;
}) {
  return (
    <BooksScreen
      initialListId={initialListId}
      topBar={({ action }) => <TopBar title="Books" action={action} />}
    />
  );
}
