use super::common::{get_str, get_usize};
use serde_json::{json, Value};
use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap, VecDeque};

// ============================================================================
// Kernel 16: `cs_algo_trace` (Graph BFS/DFS/Dijkstra/A*, DP, SegTree, BIT, Sorting)
// ============================================================================

fn parse_i64_array(p: &Value, key: &str, default: &[i64]) -> Vec<i64> {
    p.get(key)
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_i64().or_else(|| v.as_f64().map(|f| f.round() as i64)))
                .take(48)
                .collect::<Vec<_>>()
        })
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| default.to_vec())
}

struct ParsedGraph {
    n: usize,
    adj: Vec<Vec<(usize, i64)>>,
    coords: Vec<(f64, f64)>,
}

fn parse_graph(p: &Value) -> ParsedGraph {
    let default_edges = vec![
        (0, 1, 4), (0, 2, 2), (1, 2, 1), (1, 3, 5),
        (2, 3, 8), (2, 4, 10), (3, 4, 2), (3, 5, 6), (4, 5, 3),
    ];
    let n = get_usize(p, "node_count", 6, 2, 32);
    let mut adj = vec![Vec::new(); n];
    if let Some(edges) = p.get("edges").and_then(Value::as_array) {
        for e in edges {
            let u = get_usize(e, "u", 0, 0, n - 1);
            let v = get_usize(e, "v", 0, 0, n - 1);
            let w = e.get("w").and_then(Value::as_i64).unwrap_or(1).max(1);
            let directed = e.get("directed").and_then(Value::as_bool).unwrap_or(false);
            adj[u].push((v, w));
            if !directed && u != v {
                adj[v].push((u, w));
            }
        }
    } else {
        for (u, v, w) in default_edges {
            if u < n && v < n {
                adj[u].push((v, w));
                adj[v].push((u, w));
            }
        }
    }
    let coords: Vec<(f64, f64)> = (0..n)
        .map(|i| {
            let angle = 2.0 * std::f64::consts::PI * (i as f64 / n as f64);
            (angle.cos() * 5.0, angle.sin() * 5.0)
        })
        .collect();
    ParsedGraph { n, adj, coords }
}

fn trace_bfs(n: usize, adj: &[Vec<(usize, i64)>], start: usize, goal: usize) -> Value {
    let mut visited = vec![false; n];
    let mut parent = vec![None; n];
    let mut dist = vec![-1i64; n];
    let mut queue = VecDeque::new();
    let mut steps = Vec::new();

    visited[start] = true;
    dist[start] = 0;
    queue.push_back(start);

    while let Some(u) = queue.pop_front() {
        let mut relaxed = Vec::new();
        for &(v, _) in &adj[u] {
            if !visited[v] {
                visited[v] = true;
                parent[v] = Some(u);
                dist[v] = dist[u] + 1;
                queue.push_back(v);
                relaxed.push(v);
            }
        }
        steps.push(json!({
            "current": u,
            "discovered": relaxed,
            "queue": queue.iter().copied().collect::<Vec<_>>(),
            "dist": dist.clone()
        }));
        if u == goal {
            break;
        }
    }

    let path = reconstruct_path(&parent, start, goal);
    json!({
        "algo": "bfs",
        "start": start,
        "goal": goal,
        "found": !path.is_empty(),
        "path": path,
        "dist": dist,
        "step_count": steps.len(),
        "steps": steps
    })
}

fn trace_dfs(n: usize, adj: &[Vec<(usize, i64)>], start: usize, goal: usize) -> Value {
    let mut visited = vec![false; n];
    let mut parent = vec![None; n];
    let mut stack = vec![start];
    let mut order = Vec::new();
    let mut steps = Vec::new();

    while let Some(u) = stack.pop() {
        if visited[u] {
            continue;
        }
        visited[u] = true;
        order.push(u);
        let mut pushed = Vec::new();
        for &(v, _) in adj[u].iter().rev() {
            if !visited[v] {
                if parent[v].is_none() && v != start {
                    parent[v] = Some(u);
                }
                stack.push(v);
                pushed.push(v);
            }
        }
        steps.push(json!({
            "current": u,
            "pushed": pushed,
            "stack": stack.clone(),
            "visited_order": order.clone()
        }));
        if u == goal {
            break;
        }
    }
    let path = reconstruct_path(&parent, start, goal);
    json!({
        "algo": "dfs",
        "start": start,
        "goal": goal,
        "order": order,
        "path": path,
        "step_count": steps.len(),
        "steps": steps
    })
}

fn trace_dijkstra_or_astar(
    n: usize,
    adj: &[Vec<(usize, i64)>],
    coords: &[(f64, f64)],
    start: usize,
    goal: usize,
    use_astar: bool,
) -> Value {
    let inf = i64::MAX / 4;
    let mut g_score = vec![inf; n];
    let mut parent = vec![None; n];
    let mut heap: BinaryHeap<Reverse<(i64, usize)>> = BinaryHeap::new();
    let mut steps = Vec::new();

    let h_fn = |u: usize| -> i64 {
        if !use_astar {
            return 0;
        }
        let dx = coords[u].0 - coords[goal].0;
        let dy = coords[u].1 - coords[goal].1;
        dx.hypot(dy).floor() as i64
    };

    g_score[start] = 0;
    heap.push(Reverse((h_fn(start), start)));

    while let Some(Reverse((f_cur, u))) = heap.pop() {
        if g_score[u] + h_fn(u) < f_cur {
            continue;
        }
        let mut relaxed = Vec::new();
        for &(v, w) in &adj[u] {
            let cand = g_score[u].saturating_add(w);
            if cand < g_score[v] {
                g_score[v] = cand;
                parent[v] = Some(u);
                heap.push(Reverse((cand + h_fn(v), v)));
                relaxed.push(json!({ "to": v, "new_dist": cand }));
            }
        }
        let dist_view: Vec<Value> = g_score
            .iter()
            .map(|&d| if d >= inf { Value::Null } else { json!(d) })
            .collect();
        steps.push(json!({
            "current": u,
            "f_score": f_cur,
            "relaxed": relaxed,
            "dist": dist_view
        }));
        if u == goal {
            break;
        }
    }

    let path = reconstruct_path(&parent, start, goal);
    let cost = if g_score[goal] < inf { Some(g_score[goal]) } else { None };
    json!({
        "algo": if use_astar { "astar" } else { "dijkstra" },
        "start": start,
        "goal": goal,
        "cost": cost,
        "path": path,
        "step_count": steps.len(),
        "steps": steps
    })
}

fn reconstruct_path(parent: &[Option<usize>], start: usize, goal: usize) -> Vec<usize> {
    if start == goal {
        return vec![start];
    }
    if parent[goal].is_none() {
        return Vec::new();
    }
    let mut path = Vec::new();
    let mut cur = Some(goal);
    let mut guard = parent.len() + 1;
    while let Some(u) = cur {
        path.push(u);
        if u == start || guard == 0 {
            break;
        }
        cur = parent[u];
        guard -= 1;
    }
    path.reverse();
    if path.first() == Some(&start) {
        path
    } else {
        Vec::new()
    }
}

fn trace_quicksort(mut arr: Vec<i64>) -> Value {
    let mut steps = Vec::new();
    let mut comparisons = 0usize;
    let mut swaps = 0usize;

    fn qs(
        a: &mut [i64],
        lo: isize,
        hi: isize,
        steps: &mut Vec<Value>,
        comps: &mut usize,
        swaps: &mut usize,
    ) {
        if lo >= hi {
            return;
        }
        let pivot = a[hi as usize];
        let mut i = lo;
        for j in lo..hi {
            *comps += 1;
            if a[j as usize] <= pivot {
                if i != j {
                    a.swap(i as usize, j as usize);
                    *swaps += 1;
                }
                i += 1;
            }
        }
        if i != hi {
            a.swap(i as usize, hi as usize);
            *swaps += 1;
        }
        if steps.len() < 120 {
            steps.push(json!({
                "lo": lo,
                "hi": hi,
                "pivot_idx": i,
                "pivot": pivot,
                "array": a.to_vec()
            }));
        }
        qs(a, lo, i - 1, steps, comps, swaps);
        qs(a, i + 1, hi, steps, comps, swaps);
    }

    if !arr.is_empty() {
        let last = arr.len() as isize - 1;
        qs(&mut arr, 0, last, &mut steps, &mut comparisons, &mut swaps);
    }
    json!({
        "algo": "quicksort",
        "sorted": arr,
        "comparisons": comparisons,
        "swaps": swaps,
        "step_count": steps.len(),
        "steps": steps
    })
}

fn trace_mergesort(mut arr: Vec<i64>) -> Value {
    let mut steps = Vec::new();
    let mut comparisons = 0usize;
    let n = arr.len();
    let mut width = 1usize;
    while width < n {
        let mut i = 0;
        while i < n {
            let mid = (i + width).min(n);
            let right = (i + 2 * width).min(n);
            let mut merged = Vec::with_capacity(right - i);
            let (mut l, mut r) = (i, mid);
            while l < mid && r < right {
                comparisons += 1;
                if arr[l] <= arr[r] {
                    merged.push(arr[l]);
                    l += 1;
                } else {
                    merged.push(arr[r]);
                    r += 1;
                }
            }
            merged.extend_from_slice(&arr[l..mid]);
            merged.extend_from_slice(&arr[r..right]);
            arr[i..right].copy_from_slice(&merged);
            if steps.len() < 120 {
                steps.push(json!({ "left": i, "mid": mid, "right": right, "array": arr.clone() }));
            }
            i += 2 * width;
        }
        width *= 2;
    }
    json!({
        "algo": "mergesort",
        "sorted": arr,
        "comparisons": comparisons,
        "step_count": steps.len(),
        "steps": steps
    })
}

fn trace_heapsort(mut arr: Vec<i64>) -> Value {
    let mut steps = Vec::new();
    let mut swaps = 0usize;
    let n = arr.len();
    let sift_down = |a: &mut [i64], mut root: usize, end: usize, sw: &mut usize| {
        loop {
            let left = 2 * root + 1;
            if left >= end {
                break;
            }
            let mut largest = root;
            if a[left] > a[largest] {
                largest = left;
            }
            if left + 1 < end && a[left + 1] > a[largest] {
                largest = left + 1;
            }
            if largest == root {
                break;
            }
            a.swap(root, largest);
            *sw += 1;
            root = largest;
        }
    };
    for start in (0..n / 2).rev() {
        sift_down(&mut arr, start, n, &mut swaps);
    }
    steps.push(json!({ "phase": "heapify", "heap_size": n, "array": arr.clone() }));
    for end in (1..n).rev() {
        arr.swap(0, end);
        swaps += 1;
        sift_down(&mut arr, 0, end, &mut swaps);
        if steps.len() < 120 {
            steps.push(json!({ "phase": "extract", "heap_size": end, "array": arr.clone() }));
        }
    }
    json!({
        "algo": "heapsort",
        "sorted": arr,
        "swaps": swaps,
        "step_count": steps.len(),
        "steps": steps
    })
}

fn trace_dp_knapsack(p: &Value) -> Value {
    let weights = parse_i64_array(p, "weights", &[2, 3, 4, 5]);
    let values = parse_i64_array(p, "values", &[3, 4, 5, 8]);
    let cap = get_usize(p, "capacity", 8, 1, 64);
    let n = weights.len().min(values.len()).min(20);
    let mut dp = vec![vec![0i64; cap + 1]; n + 1];
    let mut steps = Vec::new();

    for i in 1..=n {
        let w = weights[i - 1].max(1) as usize;
        let v = values[i - 1].max(0);
        for c in 0..=cap {
            dp[i][c] = dp[i - 1][c];
            if w <= c {
                dp[i][c] = dp[i][c].max(dp[i - 1][c - w] + v);
            }
        }
        steps.push(json!({ "item_index": i - 1, "weight": w, "value": v, "row": dp[i].clone() }));
    }

    let mut chosen = Vec::new();
    let mut c = cap;
    for i in (1..=n).rev() {
        if dp[i][c] != dp[i - 1][c] {
            chosen.push(i - 1);
            c = c.saturating_sub(weights[i - 1].max(1) as usize);
        }
    }
    chosen.reverse();

    json!({
        "algo": "dp_knapsack",
        "capacity": cap,
        "max_value": dp[n][cap],
        "chosen_items": chosen,
        "dp_table": dp,
        "steps": steps
    })
}

fn trace_dp_lis(arr: Vec<i64>) -> Value {
    let n = arr.len();
    let mut dp = vec![1usize; n];
    let mut prev = vec![None; n];
    let mut steps = Vec::new();

    for i in 0..n {
        for j in 0..i {
            if arr[j] < arr[i] && dp[j] + 1 > dp[i] {
                dp[i] = dp[j] + 1;
                prev[i] = Some(j);
            }
        }
        steps.push(json!({ "i": i, "value": arr[i], "dp": dp.clone() }));
    }
    let (best_idx, best_len) = dp
        .iter()
        .enumerate()
        .max_by_key(|&(_, &v)| v)
        .map(|(i, &v)| (i, v))
        .unwrap_or((0, 0));
    let mut seq = Vec::new();
    if n > 0 {
        let mut cur = Some(best_idx);
        while let Some(i) = cur {
            seq.push(arr[i]);
            cur = prev[i];
        }
        seq.reverse();
    }
    json!({
        "algo": "dp_lis",
        "array": arr,
        "lis_length": best_len,
        "lis_sequence": seq,
        "steps": steps
    })
}

fn trace_dp_lcs(s1: &str, s2: &str) -> Value {
    let a: Vec<char> = s1.chars().take(24).collect();
    let b: Vec<char> = s2.chars().take(24).collect();
    let (m, n) = (a.len(), b.len());
    let mut dp = vec![vec![0usize; n + 1]; m + 1];
    for i in 1..=m {
        for j in 1..=n {
            dp[i][j] = if a[i - 1] == b[j - 1] {
                dp[i - 1][j - 1] + 1
            } else {
                dp[i - 1][j].max(dp[i][j - 1])
            };
        }
    }
    let mut lcs = Vec::new();
    let (mut i, mut j) = (m, n);
    while i > 0 && j > 0 {
        if a[i - 1] == b[j - 1] {
            lcs.push(a[i - 1]);
            i -= 1;
            j -= 1;
        } else if dp[i - 1][j] >= dp[i][j - 1] {
            i -= 1;
        } else {
            j -= 1;
        }
    }
    lcs.reverse();
    json!({
        "algo": "dp_lcs",
        "s1": s1,
        "s2": s2,
        "lcs_length": dp[m][n],
        "lcs": lcs.into_iter().collect::<String>(),
        "dp_table": dp
    })
}

fn trace_segtree(arr: Vec<i64>, q_l: usize, q_r: usize) -> Value {
    let n = arr.len().max(1);
    let mut size = 1usize;
    while size < n {
        size <<= 1;
    }
    let mut tree = vec![0i64; 2 * size];
    for (i, &v) in arr.iter().enumerate() {
        tree[size + i] = v;
    }
    for i in (1..size).rev() {
        tree[i] = tree[2 * i] + tree[2 * i + 1];
    }

    let ql = q_l.min(n - 1);
    let qr = q_r.clamp(ql, n - 1);
    let mut visited = Vec::new();
    let mut sum = 0i64;
    let (mut l, mut r) = (ql + size, qr + size);
    while l <= r {
        if l % 2 == 1 {
            sum += tree[l];
            visited.push(json!({ "node": l, "value": tree[l] }));
            l += 1;
        }
        if r % 2 == 0 {
            sum += tree[r];
            visited.push(json!({ "node": r, "value": tree[r] }));
            if r == 0 {
                break;
            }
            r -= 1;
        }
        l >>= 1;
        r >>= 1;
    }

    json!({
        "algo": "segtree",
        "array": arr,
        "size_pow2": size,
        "tree": tree,
        "query": [ql, qr],
        "range_sum": sum,
        "visited_nodes": visited
    })
}

fn trace_fenwick(arr: Vec<i64>, prefix_idx: usize) -> Value {
    let n = arr.len().max(1);
    let mut bit = vec![0i64; n + 1];
    for (i, &v) in arr.iter().enumerate() {
        let mut idx = i + 1;
        while idx <= n {
            bit[idx] += v;
            idx += idx.isolate_lowest_one();
        }
    }
    let mut idx = (prefix_idx + 1).min(n);
    let mut sum = 0i64;
    let mut jumps = Vec::new();
    while idx > 0 {
        sum += bit[idx];
        jumps.push(json!({ "bit_index": idx, "value": bit[idx], "running_sum": sum }));
        idx -= idx.isolate_lowest_one();
    }
    json!({
        "algo": "fenwick",
        "array": arr,
        "bit": bit,
        "prefix_index": prefix_idx.min(n - 1),
        "prefix_sum": sum,
        "jumps": jumps
    })
}

pub fn compute_algo_trace(p: &Value) -> Result<Value, String> {
    let algo = get_str(p, "algo", "dijkstra");
    match algo {
        "bfs" => {
            let g = parse_graph(p);
            let start = get_usize(p, "start", 0, 0, g.n - 1);
            let goal = get_usize(p, "goal", g.n - 1, 0, g.n - 1);
            Ok(trace_bfs(g.n, &g.adj, start, goal))
        }
        "dfs" => {
            let g = parse_graph(p);
            let start = get_usize(p, "start", 0, 0, g.n - 1);
            let goal = get_usize(p, "goal", g.n - 1, 0, g.n - 1);
            Ok(trace_dfs(g.n, &g.adj, start, goal))
        }
        "dijkstra" => {
            let g = parse_graph(p);
            let start = get_usize(p, "start", 0, 0, g.n - 1);
            let goal = get_usize(p, "goal", g.n - 1, 0, g.n - 1);
            Ok(trace_dijkstra_or_astar(g.n, &g.adj, &g.coords, start, goal, false))
        }
        "astar" => {
            let g = parse_graph(p);
            let start = get_usize(p, "start", 0, 0, g.n - 1);
            let goal = get_usize(p, "goal", g.n - 1, 0, g.n - 1);
            Ok(trace_dijkstra_or_astar(g.n, &g.adj, &g.coords, start, goal, true))
        }
        "dp_knapsack" => Ok(trace_dp_knapsack(p)),
        "dp_lis" => Ok(trace_dp_lis(parse_i64_array(p, "array", &[10, 9, 2, 5, 3, 7, 101, 18]))),
        "dp_lcs" => Ok(trace_dp_lcs(get_str(p, "s1", "ABCBDAB"), get_str(p, "s2", "BDCABA"))),
        "segtree" => {
            let arr = parse_i64_array(p, "array", &[3, 1, 4, 1, 5, 9, 2, 6]);
            let ql = get_usize(p, "query_l", 1, 0, arr.len().saturating_sub(1));
            let qr = get_usize(p, "query_r", 5, ql, arr.len().saturating_sub(1));
            Ok(trace_segtree(arr, ql, qr))
        }
        "fenwick" => {
            let arr = parse_i64_array(p, "array", &[3, 2, -1, 6, 5, 4, -3, 3]);
            let q = get_usize(p, "prefix_index", 5, 0, arr.len().saturating_sub(1));
            Ok(trace_fenwick(arr, q))
        }
        "mergesort" => Ok(trace_mergesort(parse_i64_array(p, "array", &[38, 27, 43, 3, 9, 82, 10]))),
        "heapsort" => Ok(trace_heapsort(parse_i64_array(p, "array", &[12, 11, 13, 5, 6, 7]))),
        _ => Ok(trace_quicksort(parse_i64_array(p, "array", &[10, 7, 8, 9, 1, 5]))),
    }
}

pub fn eval_f32_algo_trace(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_algo_trace(p) else {
        return Vec::new();
    };
    if let Some(sorted) = val.get("sorted").and_then(Value::as_array) {
        return sorted
            .iter()
            .map(|v| v.as_f64().unwrap_or(0.0) as f32)
            .collect();
    }
    if let Some(path) = val.get("path").and_then(Value::as_array) {
        return path
            .iter()
            .map(|v| v.as_f64().unwrap_or(0.0) as f32)
            .collect();
    }
    Vec::new()
}

// ============================================================================
// Kernel 17: `cs_logic_gates` (Combinational Gate DAG Evaluator + Truth Table)
// ============================================================================

fn eval_gate_kind(kind: &str, inputs: &[bool]) -> bool {
    match kind {
        "AND" => !inputs.is_empty() && inputs.iter().all(|&b| b),
        "OR" => inputs.iter().any(|&b| b),
        "NOT" => !inputs.first().copied().unwrap_or(false),
        "NAND" => !(!inputs.is_empty() && inputs.iter().all(|&b| b)),
        "NOR" => !inputs.iter().any(|&b| b),
        "XOR" => inputs.iter().fold(false, |acc, &b| acc ^ b),
        "XNOR" => !inputs.iter().fold(false, |acc, &b| acc ^ b),
        "BUF" => inputs.first().copied().unwrap_or(false),
        _ => false,
    }
}

pub fn compute_logic_gates(p: &Value) -> Result<Value, String> {
    // Default half/full adder DAG if gates omitted
    let default_inputs = json!(["A", "B", "Cin"]);
    let default_gates = json!([
        { "id": "X1", "kind": "XOR", "inputs": ["A", "B"] },
        { "id": "SUM", "kind": "XOR", "inputs": ["X1", "Cin"] },
        { "id": "A1", "kind": "AND", "inputs": ["A", "B"] },
        { "id": "A2", "kind": "AND", "inputs": ["X1", "Cin"] },
        { "id": "COUT", "kind": "OR", "inputs": ["A1", "A2"] }
    ]);

    let input_names: Vec<String> = p
        .get("inputs")
        .and_then(Value::as_array)
        .unwrap_or_else(|| default_inputs.as_array().expect("inputs"))
        .iter()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .take(6)
        .collect();

    let gates = p
        .get("gates")
        .and_then(Value::as_array)
        .unwrap_or_else(|| default_gates.as_array().expect("gates"));

    let eval_circuit = |in_map: &HashMap<String, bool>| -> HashMap<String, bool> {
        let mut signals = in_map.clone();
        // Multi-pass topological relaxation (up to gates.len() passes handles arbitrary ordering)
        for _ in 0..=gates.len() {
            let mut changed = false;
            for g in gates {
                let id = get_str(g, "id", "");
                if id.is_empty() {
                    continue;
                }
                let kind = get_str(g, "kind", "AND").to_ascii_uppercase();
                let ins: Vec<bool> = g
                    .get("inputs")
                    .and_then(Value::as_array)
                    .map(|arr| {
                        arr.iter()
                            .filter_map(Value::as_str)
                            .map(|name| signals.get(name).copied().unwrap_or(false))
                            .collect()
                    })
                    .unwrap_or_default();
                let val = eval_gate_kind(&kind, &ins);
                if signals.get(id).copied() != Some(val) {
                    signals.insert(id.to_string(), val);
                    changed = true;
                }
            }
            if !changed {
                break;
            }
        }
        signals
    };

    let mut current_in: HashMap<String, bool> = HashMap::new();
    for name in &input_names {
        let v = p
            .get("values")
            .and_then(|vals| vals.get(name))
            .and_then(|x| x.as_bool().or_else(|| x.as_i64().map(|n| n != 0)))
            .unwrap_or(false);
        current_in.insert(name.clone(), v);
    }
    let current_signals = eval_circuit(&current_in);

    let output_names: Vec<String> = p
        .get("outputs")
        .and_then(Value::as_array)
        .map(|arr| arr.iter().filter_map(Value::as_str).map(str::to_string).collect())
        .filter(|v: &Vec<String>| !v.is_empty())
        .unwrap_or_else(|| {
            gates
                .iter()
                .filter_map(|g| g.get("id").and_then(Value::as_str).map(str::to_string))
                .collect()
        });

    let rows_count = 1usize << input_names.len().min(5);
    let mut truth_table = Vec::with_capacity(rows_count);
    for mask in 0..rows_count {
        let mut m = HashMap::new();
        let mut row_in = serde_json::Map::new();
        for (bit_i, name) in input_names.iter().enumerate() {
            let shift = input_names.len() - 1 - bit_i;
            let bit = ((mask >> shift) & 1) == 1;
            m.insert(name.clone(), bit);
            row_in.insert(name.clone(), json!(u8::from(bit)));
        }
        let sig = eval_circuit(&m);
        let mut row_out = serde_json::Map::new();
        for out_name in &output_names {
            let bit = sig.get(out_name).copied().unwrap_or(false);
            row_out.insert(out_name.clone(), json!(u8::from(bit)));
        }
        truth_table.push(json!({ "inputs": row_in, "outputs": row_out }));
    }

    Ok(json!({
        "inputs": input_names,
        "outputs": output_names,
        "signals": current_signals,
        "truth_table": truth_table
    }))
}

pub fn eval_f32_logic_gates(p: &Value) -> Vec<f32> {
    let Ok(val) = compute_logic_gates(p) else {
        return Vec::new();
    };
    let Some(tt) = val.get("truth_table").and_then(Value::as_array) else {
        return Vec::new();
    };
    let Some(outs) = val.get("outputs").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut flat = Vec::with_capacity(tt.len() * outs.len());
    for row in tt {
        for o in outs {
            let k = o.as_str().unwrap_or("");
            flat.push(row["outputs"][k].as_f64().unwrap_or(0.0) as f32);
        }
    }
    flat
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dijkstra_knapsack_segtree_and_full_adder_logic() {
        let dj = compute_algo_trace(&json!({ "algo": "dijkstra", "start": 0, "goal": 5 })).unwrap();
        // Shortest path: 0->2(2)->1(3)->3(8)->4(10)->5(13)
        assert_eq!(dj["cost"], 13);
        assert_eq!(dj["path"][0], 0);
        assert_eq!(dj["path"].as_array().unwrap().last().unwrap(), 5);

        let kp = compute_algo_trace(&json!({ "algo": "dp_knapsack", "capacity": 8 })).unwrap();
        assert_eq!(kp["max_value"], 12); // weight 3(4) + weight 5(8) = 12

        let st = compute_algo_trace(&json!({
            "algo": "segtree",
            "array": [1, 2, 3, 4, 5],
            "query_l": 1,
            "query_r": 3
        }))
        .unwrap();
        assert_eq!(st["range_sum"], 9); // 2 + 3 + 4 = 9

        let lg = compute_logic_gates(&json!({
            "values": { "A": true, "B": true, "Cin": true }
        }))
        .unwrap();
        assert_eq!(lg["signals"]["SUM"], true);
        assert_eq!(lg["signals"]["COUT"], true);
        assert_eq!(lg["truth_table"].as_array().unwrap().len(), 8);
    }
}
