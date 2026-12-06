//! A small layered layout for diagrams that arrive without positions, such as Mermaid flowcharts.

use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Direction {
    Down,
    Up,
    Right,
    Left,
}

impl Direction {
    fn horizontal(self) -> bool {
        matches!(self, Direction::Right | Direction::Left)
    }
}

const RANK_GAP: f64 = 90.0;
const NODE_GAP: f64 = 50.0;
const GROUP_GAP: f64 = 140.0;

/// Places each node (given as width and height) in ranks that follow the edges, returning top-left corners.
///
/// `groups` gives each node's innermost subgraph, if any. Each group gets its own lane across all ranks,
/// wide enough apart that the frames drawn around subgraphs (and their parents) don't overlap.
pub fn layered(
    sizes: &[(f64, f64)],
    edges: &[(usize, usize)],
    groups: &[Option<usize>],
    direction: Direction,
) -> Vec<(f64, f64)> {
    let count = sizes.len();
    let ranks = ranks(count, edges);
    let rank_count = ranks.iter().max().map_or(0, |r| r + 1);
    let order = ordered(count, edges, &ranks, rank_count);

    // Measure along the rank (breadth) and across it (depth), whichever way the diagram flows.
    let breadth = |i: usize| if direction.horizontal() { sizes[i].1 } else { sizes[i].0 };
    let depth = |i: usize| if direction.horizontal() { sizes[i].0 } else { sizes[i].1 };

    // Number the lanes in order of first appearance, once, so placement stays linear in the node count.
    let mut lane_numbers: HashMap<Option<usize>, usize> = HashMap::new();
    let lane_of: Vec<usize> = (0..count)
        .map(|i| {
            let next = lane_numbers.len();
            *lane_numbers.entry(groups.get(i).copied().flatten()).or_insert(next)
        })
        .collect();
    let lane_count = lane_numbers.len();

    let by_lane = |rank: &[usize]| {
        let mut lanes: Vec<Vec<usize>> = vec![Vec::new(); lane_count];
        for &i in rank {
            lanes[lane_of[i]].push(i);
        }
        lanes
    };
    let span = |members: &[usize]| {
        members.iter().map(|&i| breadth(i)).sum::<f64>() + NODE_GAP * members.len().saturating_sub(1) as f64
    };

    let mut lane_width = vec![0.0_f64; lane_count];
    for rank in &order {
        for (lane, members) in by_lane(rank).iter().enumerate() {
            lane_width[lane] = lane_width[lane].max(span(members));
        }
    }

    let mut lane_start = Vec::with_capacity(lane_count);
    let mut cursor = 0.0;
    for width in &lane_width {
        lane_start.push(cursor);
        cursor += width + GROUP_GAP;
    }

    let mut positions = vec![(0.0, 0.0); count];
    let mut rank_start = 0.0;

    for rank in &order {
        let rank_depth = rank.iter().map(|&i| depth(i)).fold(0.0, f64::max);

        for (lane, members) in by_lane(rank).into_iter().enumerate() {
            let mut along = lane_start[lane] + (lane_width[lane] - span(&members)) / 2.0;

            for i in members {
                let across = rank_start + (rank_depth - depth(i)) / 2.0;
                positions[i] = if direction.horizontal() {
                    (across, along)
                } else {
                    (along, across)
                };
                along += breadth(i) + NODE_GAP;
            }
        }

        rank_start += rank_depth + RANK_GAP;
    }

    if matches!(direction, Direction::Up | Direction::Left) {
        let total = rank_start - RANK_GAP;
        for (i, position) in positions.iter_mut().enumerate() {
            if direction == Direction::Up {
                position.1 = total - position.1 - sizes[i].1;
            } else {
                position.0 = total - position.0 - sizes[i].0;
            }
        }
    }

    positions
}

/// Puts each node one rank below the furthest node that points to it, ignoring edges that close a cycle.
fn ranks(count: usize, edges: &[(usize, usize)]) -> Vec<usize> {
    let mut outgoing: Vec<Vec<usize>> = vec![Vec::new(); count];
    for &(from, to) in edges {
        if from != to {
            outgoing[from].push(to);
        }
    }

    // Depth-first search from each node in source order; an edge back to a node still on the stack closes a cycle.
    let mut state = vec![0u8; count];
    let mut forward: Vec<(usize, usize)> = Vec::new();
    for start in 0..count {
        if state[start] != 0 {
            continue;
        }
        let mut stack = vec![(start, 0usize)];
        state[start] = 1;

        while let Some(&mut (node, ref mut next)) = stack.last_mut() {
            if let Some(&child) = outgoing[node].get(*next) {
                *next += 1;
                match state[child] {
                    0 => {
                        forward.push((node, child));
                        state[child] = 1;
                        stack.push((child, 0));
                    }
                    2 => forward.push((node, child)),
                    _ => {}
                }
            } else {
                state[node] = 2;
                stack.pop();
            }
        }
    }

    let mut incoming = vec![0usize; count];
    let mut targets: Vec<Vec<usize>> = vec![Vec::new(); count];
    for &(from, to) in &forward {
        incoming[to] += 1;
        targets[from].push(to);
    }

    let mut rank = vec![0usize; count];
    let mut ready: Vec<usize> = (0..count).filter(|&i| incoming[i] == 0).rev().collect();
    while let Some(node) = ready.pop() {
        for &to in &targets[node] {
            rank[to] = rank[to].max(rank[node] + 1);
            incoming[to] -= 1;
            if incoming[to] == 0 {
                ready.push(to);
            }
        }
    }

    rank
}

/// Orders nodes within each rank to cut down on crossing lines, by repeatedly sorting on neighbours' positions.
fn ordered(count: usize, edges: &[(usize, usize)], ranks: &[usize], rank_count: usize) -> Vec<Vec<usize>> {
    let mut order: Vec<Vec<usize>> = vec![Vec::new(); rank_count];
    for node in 0..count {
        order[ranks[node]].push(node);
    }

    let mut neighbours: Vec<Vec<usize>> = vec![Vec::new(); count];
    for &(from, to) in edges {
        if from != to {
            neighbours[from].push(to);
            neighbours[to].push(from);
        }
    }

    for sweep in 0..4 {
        let position: HashMap<usize, f64> = order
            .iter()
            .flat_map(|rank| rank.iter().enumerate().map(|(i, &node)| (node, i as f64)))
            .collect();
        let downward = sweep % 2 == 0;

        for rank in &mut order {
            let mut keyed: Vec<(f64, usize)> = rank
                .iter()
                .enumerate()
                .map(|(i, &node)| {
                    let near: Vec<f64> = neighbours[node]
                        .iter()
                        .filter(|&&n| {
                            if downward {
                                ranks[n] < ranks[node]
                            } else {
                                ranks[n] > ranks[node]
                            }
                        })
                        .map(|n| position[n])
                        .collect();
                    let key = if near.is_empty() {
                        i as f64
                    } else {
                        near.iter().sum::<f64>() / near.len() as f64
                    };
                    (key, node)
                })
                .collect();
            keyed.sort_by(|a, b| a.0.total_cmp(&b.0));
            *rank = keyed.into_iter().map(|(_, node)| node).collect();
        }
    }

    order
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranks_follow_edges_and_survive_cycles() {
        assert_eq!(ranks(4, &[(0, 1), (1, 2), (0, 2), (2, 3)]), vec![0, 1, 2, 3]);
        assert_eq!(ranks(3, &[(0, 1), (1, 2), (2, 0)]), vec![0, 1, 2]);
    }

    #[test]
    fn flows_in_the_requested_direction() {
        let sizes = [(100.0, 50.0), (100.0, 50.0)];
        let edges = [(0, 1)];
        let groups = [None, None];

        let down = layered(&sizes, &edges, &groups, Direction::Down);
        assert!(down[1].1 > down[0].1);
        assert_eq!(down[0].0, down[1].0);

        let right = layered(&sizes, &edges, &groups, Direction::Right);
        assert!(right[1].0 > right[0].0);

        let up = layered(&sizes, &edges, &groups, Direction::Up);
        assert!(up[1].1 < up[0].1);
    }

    #[test]
    fn places_many_groups_quickly() {
        let count = 2_000;
        let sizes = vec![(100.0, 50.0); count];
        let groups: Vec<Option<usize>> = (0..count).map(Some).collect();
        let started = std::time::Instant::now();

        layered(&sizes, &[], &groups, Direction::Down);
        assert!(started.elapsed().as_millis() < 500, "took {:?}", started.elapsed());
    }

    #[test]
    fn keeps_groups_in_separate_lanes() {
        let sizes = [(100.0, 50.0); 4];
        let edges = [(0, 1), (2, 3)];
        let groups = [Some(0), Some(0), Some(1), Some(1)];
        let positions = layered(&sizes, &edges, &groups, Direction::Down);

        let first_right = positions[0].0.max(positions[1].0) + 100.0;
        let second_left = positions[2].0.min(positions[3].0);
        assert!(second_left - first_right >= GROUP_GAP);
    }
}
