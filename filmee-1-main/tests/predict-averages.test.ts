import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePredictionAverages } from "../components/predict/usePredictionAverages";
import { fetchPredictionAverages } from "../services/predictService";
vi.mock("../services/predictService", () => ({ fetchPredictionAverages: vi.fn() }));
const fetchAverages = vi.mocked(fetchPredictionAverages);
const result = (amount = 6500) => ({ averages: [{ movieId: "101", predictionCount: 2, averageOpeningLakh: amount }] });
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });

it('shows unknown totals until loaded, real zero for an empty film, and retains verified totals through an outage', async () => {
  vi.useFakeTimers();
  fetchAverages.mockResolvedValueOnce({ ...result(), totalPredictions: 19 }).mockRejectedValueOnce(Error('offline'));
  const hook = renderHook(() => usePredictionAverages('101,102', true, '0', true));
  expect(hook.result.current.counts).toEqual({});expect(hook.result.current.totalPredictions).toBeUndefined();
  await act(async () => {});
  expect(hook.result.current.counts).toEqual({ '101': 2, '102': 0 });expect(hook.result.current.totalPredictions).toBe(19);
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(hook.result.current.totalPredictions).toBe(19);expect(hook.result.current.counts['101']).toBe(2);
});

it("updates the full average automatically, refreshes immediately after a saved edit, and removes an empty average", async () => {
  vi.useFakeTimers();
  fetchAverages.mockResolvedValueOnce(result()).mockResolvedValueOnce(result(8000))
    .mockResolvedValueOnce(result(9000)).mockResolvedValueOnce({ averages: [] });
  const hook = renderHook(({ revision }) => usePredictionAverages("101", true, revision), { initialProps: { revision: "0" } });
  await act(async () => {});
  expect(hook.result.current.averages["101"].averageOpeningLakh).toBe(6500);
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(hook.result.current.averages["101"].averageOpeningLakh).toBe(8000);
  hook.rerender({ revision: "1" });
  await act(async () => {});
  expect(hook.result.current.averages["101"].averageOpeningLakh).toBe(9000);
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(hook.result.current.averages).toEqual({});
  hook.unmount();
  await vi.advanceTimersByTimeAsync(15000);
  expect(fetchAverages).toHaveBeenCalledTimes(4);
});

it("retains a real average through a network failure and retries without requiring Try again", async () => {
  vi.useFakeTimers();
  fetchAverages.mockResolvedValueOnce(result()).mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce(result(8250));
  const hook = renderHook(() => usePredictionAverages("101", true, "0"));
  await act(async () => {});
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(hook.result.current.averages["101"].averageOpeningLakh).toBe(6500);
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(hook.result.current.averages["101"].averageOpeningLakh).toBe(8250);
});

it("coalesces focus events, aborts stale routes, and never displays a previous film's delayed response", async () => {
  vi.useFakeTimers();
  let finish!: (value: ReturnType<typeof result>) => void;
  fetchAverages.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValue({ averages: [] });
  const hook = renderHook(({ ids, active }) => usePredictionAverages(ids, active, "0"), { initialProps: { ids: "101", active: true } });
  await act(async () => { window.dispatchEvent(new Event("focus")); window.dispatchEvent(new Event("online")); });
  expect(fetchAverages).toHaveBeenCalledTimes(1);
  const oldSignal = fetchAverages.mock.calls[0][1];
  hook.rerender({ ids: "102", active: true });
  await act(async () => { finish(result()); });
  expect(oldSignal?.aborted).toBe(true);
  expect(hook.result.current.averages).toEqual({});
  hook.rerender({ ids: "102", active: false });
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(fetchAverages).toHaveBeenCalledTimes(2);
});
