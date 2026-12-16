"use client";
import { createContext } from "react";

// Preview has no Windows guard. Desktop must verify before opening a modal.
export const ExamVisible = createContext(true);
