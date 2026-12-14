// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GoogleConnect } from "./GoogleConnect";
import { jsonResponse } from "@/test/fixtures";

const CLIENT = "123-abc.apps.googleusercontent.com";
const CONNECTED = {
  keys: true,
  clientId: CLIENT,
  connected: true,
  calendars: [
    { id: "me@example.com", name: "me@example.com", on: true },
    { id: "work@example.com", name: "Work", on: false },
  ],
};

let status: unknown;
let fetchMock: ReturnType<typeof vi.fn>;
const sent = (method: string) => fetchMock.mock.calls.filter(([, init]) => init?.method === method);
const bodyOf = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string);

beforeEach(() => {
  status = { keys: false, connected: false };
  fetchMock = vi.fn(async (_input: string, init?: RequestInit) => (init?.method ? jsonResponse({ ok: true }) : jsonResponse(status)));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("GoogleConnect", () => {
  it("asks for the keys, shows the redirect address, and saves them", async () => {
    render(<GoogleConnect />);
    const save = await screen.findByRole("button", { name: "Save keys" });
    expect(screen.getByText(`${window.location.origin}/api/calendar/google/callback`)).toBeTruthy();
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Client ID"), { target: { value: CLIENT } });
    fireEvent.change(screen.getByLabelText("Client secret"), { target: { value: "s3cret" } });
    status = { keys: true, clientId: CLIENT, connected: false };
    fireEvent.click(save);
    expect(await screen.findByText("Saved. Now connect Google.")).toBeTruthy();
    expect(bodyOf(sent("PUT")[0])).toEqual({ clientId: CLIENT, clientSecret: "s3cret" });
    const link = await screen.findByRole("link", { name: "Connect Google" });
    expect(link.getAttribute("href")).toBe("/api/calendar/google/connect");
    expect(screen.getByText(/Keys saved for 123…/)).toBeTruthy();
  });

  it("shows the server's reason when the keys are refused, and ignores an empty form", async () => {
    fetchMock.mockImplementation(async (_input: string, init?: RequestInit) => (init?.method === "PUT" ? jsonResponse({ error: "That isn't a client secret" }, { status: 400 }) : jsonResponse(status)));
    render(<GoogleConnect />);
    const id = await screen.findByLabelText("Client ID");
    fireEvent.submit(id.closest("form")!);
    expect(sent("PUT")).toHaveLength(0);
    fireEvent.change(id, { target: { value: CLIENT } });
    fireEvent.change(screen.getByLabelText("Client secret"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Save keys" }));
    expect(await screen.findByText("That isn't a client secret")).toBeTruthy();
  });

  it("says so when the server can't be reached", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    render(<GoogleConnect />);
    expect(await screen.findByText("Couldn't reach the server.")).toBeTruthy();
    fetchMock.mockResolvedValue(new Response("", { status: 500 }));
    cleanup();
    render(<GoogleConnect />);
    expect(await screen.findByText("Couldn't reach the server.")).toBeTruthy();
  });

  it("removes saved keys before connecting", async () => {
    status = { keys: true, clientId: CLIENT, connected: false };
    render(<GoogleConnect />);
    status = { keys: false, connected: false };
    fireEvent.click(await screen.findByRole("button", { name: "Remove keys" }));
    expect(await screen.findByText("Keys removed.")).toBeTruthy();
    expect(sent("DELETE")[0][0]).toBe("/api/calendar/google?keys=1");
    expect(await screen.findByLabelText("Client ID")).toBeTruthy();
  });

  it("ticks calendars once connected", async () => {
    status = CONNECTED;
    render(<GoogleConnect />);
    const work = await screen.findByRole("checkbox", { name: "Work" });
    expect((screen.getByRole("checkbox", { name: "me@example.com" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(work);
    await waitFor(() => expect(sent("PATCH")).toHaveLength(1));
    expect(bodyOf(sent("PATCH")[0])).toEqual({ calendars: ["me@example.com", "work@example.com"] });
    await waitFor(() => expect((screen.getByRole("checkbox", { name: "Work" }) as HTMLInputElement).checked).toBe(true));
  });

  it("puts a tick back when it can't be saved", async () => {
    status = CONNECTED;
    fetchMock.mockImplementation(async (_input: string, init?: RequestInit) => (init?.method === "PATCH" ? jsonResponse({ error: "Couldn't save the calendars" }, { status: 500 }) : jsonResponse(status)));
    render(<GoogleConnect />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Work" }));
    expect(await screen.findByText("Couldn't save the calendars")).toBeTruthy();
    expect((screen.getByRole("checkbox", { name: "Work" }) as HTMLInputElement).checked).toBe(false);
  });

  it("tags a ticked calendar's tasks, and clears it", async () => {
    status = { ...CONNECTED, calendars: [{ id: "me@example.com", name: "me@example.com", on: true, tag: "gone-tag" }, { id: "work@example.com", name: "Work", on: false }] };
    render(<GoogleConnect />);
    const pick = (await screen.findByRole("combobox", { name: "Tag for me@example.com" })) as HTMLSelectElement;
    expect(screen.queryByRole("combobox", { name: "Tag for Work" })).toBeNull();
    expect(pick.value).toBe("gone-tag");
    expect(screen.getByRole("option", { name: "Other" })).toBeTruthy();
    fireEvent.change(pick, { target: { value: "work" } });
    await waitFor(() => expect(sent("PATCH")).toHaveLength(1));
    expect(bodyOf(sent("PATCH")[0])).toEqual({ tags: { "me@example.com": "work" } });
    await waitFor(() => expect((screen.getByRole("combobox", { name: "Tag for me@example.com" }) as HTMLSelectElement).value).toBe("work"));
    fireEvent.change(screen.getByRole("combobox", { name: "Tag for me@example.com" }), { target: { value: "" } });
    await waitFor(() => expect(sent("PATCH")).toHaveLength(2));
    expect(bodyOf(sent("PATCH")[1])).toEqual({ tags: { "me@example.com": null } });
  });

  it("puts the tag back when it can't be saved", async () => {
    status = CONNECTED;
    fetchMock.mockImplementation(async (_input: string, init?: RequestInit) => (init?.method === "PATCH" ? jsonResponse({ error: "Couldn't save the calendars" }, { status: 500 }) : jsonResponse(status)));
    render(<GoogleConnect />);
    fireEvent.change(await screen.findByRole("combobox", { name: "Tag for me@example.com" }), { target: { value: "home" } });
    expect(await screen.findByText("Couldn't save the calendars")).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "Tag for me@example.com" }) as HTMLSelectElement).value).toBe("");
  });

  it("offers to connect again when Google ended the connection", async () => {
    status = { keys: true, clientId: CLIENT, connected: true, error: "Google ended the connection. Connect again." };
    render(<GoogleConnect />);
    expect(await screen.findByText("Google ended the connection. Connect again.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Connect again" }).getAttribute("href")).toBe("/api/calendar/google/connect");
  });

  it("disconnects, keeping or removing the keys", async () => {
    status = CONNECTED;
    render(<GoogleConnect />);
    status = { keys: true, clientId: CLIENT, connected: false };
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Disconnected.")).toBeTruthy();
    expect(sent("DELETE")[0][0]).toBe("/api/calendar/google");
    cleanup();
    status = CONNECTED;
    render(<GoogleConnect />);
    status = { keys: false, connected: false };
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect and remove keys" }));
    expect(await screen.findByText("Keys removed.")).toBeTruthy();
    expect(sent("DELETE")[1][0]).toBe("/api/calendar/google?keys=1");
  });

  it("shows a connected account with no calendars listed yet", async () => {
    status = { keys: true, clientId: CLIENT, connected: true };
    render(<GoogleConnect />);
    expect(await screen.findByText("Calendars on the timeline, and the tag their tasks get")).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });
});
