import { memo, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Polyline } from "react-native-svg";
import { GAME_CATALOG, getGameCatalogEntry } from "@/domain/games/catalog.data";
import { buildReplay, type ReplayRound } from "@/domain/session/replay";
import { revealRound, selectionAfterScroll } from "./replayWindow";

const colors = [
  "#FFDA79",
  "#82C6FF",
  "#D5A2FF",
  "#75E3BD",
  "#FF958B",
  "#FFA958",
  "#F998D9",
  "#C0D0DC",
];
const playerColor = (i: number) => colors[i] ?? `hsl(${(i * 137.5) % 360},75%,75%)`;
const signed = (v: number) => (v > 0 ? "+" : "") + v.toLocaleString();
const tint = (value: number) => {
  if (value > 0) return { color: "#75E3BD" };
  if (value < 0) return { color: "#FF958B" };
  return { color: "#B9BCD0" };
};
type Props = {
  rounds: readonly ReplayRound[];
  players: readonly { displayName: string }[];
  interactive?: boolean;
};

const RoundPlot = memo(function RoundPlot({
  totals,
  index,
  item,
  step,
  peak,
  active,
}: {
  totals: readonly (readonly number[])[];
  index: number;
  item: readonly number[];
  step: number;
  peak: number;
  active: boolean;
}) {
  const y = (v: number) => 80 - (70 * v) / peak;
  return (
    <Svg width={step} height={160}>
      {[peak, 0, -peak].map((v) => (
        <Line key={v} x1={0} x2={step} y1={y(v)} y2={y(v)} stroke={v ? "#39394D" : "#737588"} />
      ))}
      {active && (
        <Line x1={step / 2} x2={step / 2} y1={0} y2={160} stroke="#D4AF37" strokeDasharray="3 4" />
      )}
      {item.map((value, j) => {
        const left = index === 0 ? 0 : ((totals[index - 1]?.[j] ?? 0) + value) / 2;
        const right = ((totals[index + 1]?.[j] ?? value) + value) / 2;
        return (
          <Polyline
            key={playerColor(j)}
            points={`0,${y(left)} ${step / 2},${y(value)} ${step},${y(right)}`}
            fill="none"
            stroke={playerColor(j)}
            strokeWidth={2.5}
          />
        );
      })}
      {active &&
        item.map((value, j) => (
          <Circle
            key={playerColor(j)}
            cx={step / 2}
            cy={y(value)}
            r={4}
            fill={playerColor(j)}
            stroke="#181925"
          />
        ))}
    </Svg>
  );
});

export function SessionReplay({ rounds, players, interactive = false }: Props) {
  const replay = useMemo(() => buildReplay(rounds), [rounds]);
  const { counts, totals, win, loss } = replay;
  const [selected, setSelected] = useState(0);
  const [width, setWidth] = useState(0);
  const list = useRef<FlatList<readonly number[]>>(null);
  const first = useRef(0);
  const peak = useMemo(
    () => totals.reduce((max, row) => Math.max(max, ...row.map(Math.abs)), 1),
    [totals],
  );
  const round = rounds[selected],
    row = totals[selected];
  if (!round || !row) return null;
  const visible = Math.min(rounds.length, Math.max(1, Math.floor(width / 46)));
  const step = width / visible;

  const jump = (index: number) => {
    const target = revealRound(first.current, visible, index);
    if (target !== first.current) {
      first.current = target;
      list.current?.scrollToOffset({ offset: target * step, animated: false });
    }
    setSelected(index);
  };
  const highlights = [win, loss].map((hit) => {
    if (!hit) return null;
    const title = hit.delta > 0 ? "最大勝ち" : "最大負け";
    const content = (
      <>
        <Text style={styles.sub}>
          {title}　{hit.index + 1}局
        </Text>
        <View style={[styles.row, { maxWidth: "100%" }]}>
          <Text style={{ color: "#F9FAFB", flexShrink: 1 }} numberOfLines={1}>
            {players[hit.player]?.displayName}
          </Text>
          <Text style={[styles.bold, tint(hit.delta)]}>{signed(hit.delta)}</Text>
        </View>
      </>
    );
    return interactive ? (
      <Pressable
        key={title}
        accessibilityRole="button"
        style={styles.box}
        onPress={() => jump(hit.index)}
      >
        {content}
      </Pressable>
    ) : (
      <View key={title} style={styles.box}>
        {content}
      </View>
    );
  });
  return (
    <View style={styles.block}>
      <Text style={styles.games}>
        {GAME_CATALOG.filter((g) => counts[g.id])
          .map((g) => `${g.shortLabel} ${counts[g.id]}局`)
          .join("　/　")}
      </Text>
      {interactive && (
        <>
          <View style={styles.row}>
            <Text style={styles.bold}>累計収支の推移</Text>
            {rounds.length > visible && <Text style={styles.sub}>左右にスワイプ</Text>}
          </View>
          <View style={styles.chart}>
            <View style={styles.axis}>
              {[peak, 0, -peak].map((v) => (
                <Text key={v} style={styles.sub}>
                  {signed(v)}
                </Text>
              ))}
            </View>
            <View style={{ flex: 1 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
              {width > 0 && (
                <FlatList
                  ref={list}
                  horizontal
                  data={totals}
                  extraData={selected}
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={step}
                  decelerationRate="fast"
                  getItemLayout={(_, index) => ({ index, length: step, offset: step * index })}
                  onScroll={(e) => {
                    const next = Math.max(
                      0,
                      Math.min(
                        rounds.length - visible,
                        Math.round(e.nativeEvent.contentOffset.x / step),
                      ),
                    );
                    if (next === first.current) return;
                    setSelected(selectionAfterScroll(first.current, next, visible, selected));
                    first.current = next;
                  }}
                  scrollEventThrottle={16}
                  renderItem={({ item, index }) => {
                    const active = selected === index;
                    return (
                      <Pressable
                        style={{ width: step }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => jump(index)}
                      >
                        <RoundPlot
                          totals={totals}
                          index={index}
                          item={item}
                          step={step}
                          peak={peak}
                          active={active}
                        />
                        <Text style={[styles.tick, active && styles.active]}>{index + 1}局</Text>
                      </Pressable>
                    );
                  }}
                />
              )}
            </View>
          </View>
        </>
      )}
      {(win || loss) && <View style={styles.row}>{highlights}</View>}
      {interactive && (
        <>
          <Text style={styles.bold}>
            第{selected + 1}局　{getGameCatalogEntry(round.gameType).shortLabel}
          </Text>
          <View style={styles.row}>
            {["当時の順位", "この局", "ここまで"].map((v, i) => (
              <Text key={v} style={[styles.sub, i === 0 ? styles.name : styles.number]}>
                {v}
              </Text>
            ))}
          </View>
          {row
            .map((total, i) => ({ total, i }))
            .sort((a, b) => b.total - a.total)
            .map(({ total, i }) => {
              const delta = round.deltas[i] ?? 0;
              return (
                <View key={playerColor(i)} style={styles.row}>
                  <Text style={[styles.name, { color: playerColor(i) }]} numberOfLines={1}>
                    {1 + row.filter((v) => v > total).length}位　{players[i]?.displayName}
                  </Text>
                  <Text style={[styles.number, tint(delta)]}>{signed(delta)}</Text>
                  <Text style={[styles.number, tint(total)]}>{signed(total)}</Text>
                </View>
              );
            })}
          <View style={styles.row}>
            {[-1, 1].map((dir) => {
              const disabled = !rounds[selected + dir];
              return (
                <Pressable
                  key={dir}
                  accessibilityRole="button"
                  style={[styles.box, disabled && { opacity: 0.4 }]}
                  disabled={disabled}
                  onPress={() => jump(selected + dir)}
                >
                  <Text style={styles.bold}>{dir < 0 ? "← 前の局" : "次の局 →"}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  block: { gap: 10 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  games: { textAlign: "center", color: "#FFDA79", fontSize: 13, fontWeight: "700" },
  bold: { fontSize: 14, fontWeight: "700", color: "#F9FAFB" },
  sub: { fontSize: 12, color: "#B9BCD0" },
  chart: { flexDirection: "row" },
  axis: {
    height: 160,
    paddingVertical: 2,
    justifyContent: "space-between",
    alignItems: "flex-end",
    paddingRight: 5,
  },
  tick: { textAlign: "center", paddingVertical: 10, fontSize: 12, color: "#C7B8B2" },
  active: {
    color: "#F6D395",
    borderBottomWidth: 2,
    borderColor: "#F6D395",
    backgroundColor: "#381120",
  },
  box: {
    flex: 1,
    minHeight: 44,
    padding: 9,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#14090E",
    borderWidth: 1,
    borderColor: "rgba(246, 211, 149, 0.24)",
    gap: 2,
  },
  name: { flex: 1.4, fontWeight: "600" },
  number: { flex: 1, textAlign: "right", fontVariant: ["tabular-nums"] },
});
