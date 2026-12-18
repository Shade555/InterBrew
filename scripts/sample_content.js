// Sample learning and challenge content used by scripts/seed_sample_content.js.
// Shapes follow what the app reads:
//   scenarios/modules/lessons/quizzes -> app/components/scenario/*.jsx
//   challenge tables                 -> app/components/challenge/*/page.jsx and os-challenge/SpeedRun.jsx
// Quiz options are plain strings and correct_answer is the text of the right option,
// because lesson.jsx compares the clicked option text with correct_answer.

export const scenarios = [
  {
    title: 'CPU Scheduling on a Busy API Server',
    description:
      'Your API box has more runnable processes than cores. Explain how the OS decides who runs next and what that does to latency.',
    difficulty: 'Easy',
    modules: [
      {
        title: 'Processes, Threads and Context Switches',
        description: 'What the scheduler actually juggles and what a switch costs.',
        difficulty: 'Easy',
        order_number: 1,
        lessons: [
          {
            title: 'Process states and the PCB',
            order_number: 1,
            explanation: `A process is a program in execution: its code, data, heap, stack and the kernel's bookkeeping for it.

The kernel keeps that bookkeeping in a Process Control Block (PCB): process id, state, saved CPU registers and program counter, scheduling info (priority, CPU time used), memory info (page table pointer) and open files.

A process moves between five states:
- New: being created.
- Ready: loaded and waiting for a CPU.
- Running: executing on a CPU. One process per core at a time.
- Waiting (blocked): waiting for I/O or an event, so it cannot use a CPU even if one is free.
- Terminated: finished, waiting for the parent to collect its exit status.

Interview tip: a process blocked on disk I/O goes to Waiting, not Ready. When the I/O completes it moves to Ready, not straight to Running.`,
            quizzes: [
              {
                question: 'A process calls a blocking read() on a slow disk. Which state does it move to?',
                options: ['Ready', 'Waiting', 'Running', 'Terminated'],
                correct_answer: 'Waiting',
                explanation: 'Blocked on I/O means Waiting. It goes back to Ready only when the I/O completes.',
              },
              {
                question: 'Which of these is NOT normally stored in a process control block?',
                options: [
                  'Saved program counter and registers',
                  'Process state',
                  'Pointer to its page table',
                  'Source code of the program',
                ],
                correct_answer: 'Source code of the program',
                explanation: 'The PCB holds kernel bookkeeping (state, registers, memory and scheduling info), not the program source.',
              },
              {
                question: 'The disk I/O a process was waiting on completes. Where does the process go next?',
                options: ['Running', 'Ready', 'New', 'Terminated'],
                correct_answer: 'Ready',
                explanation: 'It becomes runnable and joins the ready queue. The scheduler decides when it actually runs.',
              },
            ],
          },
          {
            title: 'Context switches and threads',
            order_number: 2,
            explanation: `A context switch is the kernel saving the CPU state of the running task into its PCB and loading the saved state of the next task.

Direct cost: saving and restoring registers plus kernel bookkeeping, usually a few microseconds.
Indirect cost: often bigger. The new task starts with cold CPU caches, and when switching between processes the TLB entries of the old address space are useless (flushed, or tagged with ASIDs/PCIDs on modern CPUs).

Threads of the same process share the address space, heap and open files, but each thread has its own stack, registers and program counter. Switching between threads of the same process skips the address space change, so it is cheaper than a process switch.

Interview tip: more threads than cores does not mean more throughput. Past a point the box spends its time switching and refilling caches instead of doing work.`,
            quizzes: [
              {
                question: 'What do threads of the same process NOT share?',
                options: ['Heap', 'Open file descriptors', 'Stack', 'Code segment'],
                correct_answer: 'Stack',
                explanation: 'Each thread needs its own stack (and registers) to keep its own call chain.',
              },
              {
                question: 'Why is a switch between two threads of the same process usually cheaper than a switch between two processes?',
                options: [
                  'The address space stays the same, so no page table switch is needed',
                  'Threads do not have registers',
                  'Threads never enter the kernel',
                  'The scheduler skips threads',
                ],
                correct_answer: 'The address space stays the same, so no page table switch is needed',
                explanation: 'Same address space means no page table change and the TLB entries stay valid.',
              },
            ],
          },
        ],
      },
      {
        title: 'Scheduling Algorithms',
        description: 'FCFS, SJF, Round Robin and priority scheduling with real numbers.',
        difficulty: 'Easy',
        order_number: 2,
        lessons: [
          {
            title: 'FCFS and SJF',
            order_number: 1,
            explanation: `First Come First Served (FCFS) runs processes in arrival order, each one to completion. It is simple, but one long job at the front makes every short job behind it wait (the convoy effect).

Example: P1, P2, P3 all arrive at time 0 in that order with bursts of 24, 3 and 3 ms.
- FCFS waiting times: P1 0, P2 24, P3 27. Average = 17 ms.
- Short jobs first (P2, P3, P1): waiting 0, 3, 6. Average = 3 ms.

Shortest Job First (SJF) always picks the process with the shortest next CPU burst. It gives the minimum average waiting time for a given set of processes, but the OS cannot know the next burst exactly, so real schedulers estimate it from past bursts (exponential averaging).

SJF can starve long jobs if short ones keep arriving. Its preemptive version is Shortest Remaining Time First (SRTF).`,
            quizzes: [
              {
                question: 'P1 (24 ms), P2 (3 ms) and P3 (3 ms) arrive at time 0 and run FCFS in that order. What is the average waiting time?',
                options: ['3 ms', '10 ms', '17 ms', '27 ms'],
                correct_answer: '17 ms',
                explanation: 'Waiting times are 0, 24 and 27 ms, so the average is 51 / 3 = 17 ms.',
              },
              {
                question: 'Which algorithm gives the minimum average waiting time for a known set of jobs?',
                options: ['FCFS', 'Round Robin', 'Shortest Job First', 'Priority with aging'],
                correct_answer: 'Shortest Job First',
                explanation: 'Running shorter jobs first always lowers the total waiting time, which is why SJF is optimal for average waiting time.',
              },
              {
                question: 'What is the convoy effect?',
                options: [
                  'A process losing the CPU when its quantum expires',
                  'Two processes waiting on each other forever',
                  'Too many page faults slowing the system down',
                  'Short processes stuck waiting behind one long process',
                ],
                correct_answer: 'Short processes stuck waiting behind one long process',
                explanation: 'It is the classic FCFS problem: one CPU-heavy job holds up a line of short ones.',
              },
            ],
          },
          {
            title: 'Round Robin and priority scheduling',
            order_number: 2,
            explanation: `Round Robin (RR) gives each ready process a fixed time quantum, then preempts it and puts it at the back of the ready queue.

Choosing the quantum:
- Too large: RR behaves like FCFS and interactive tasks feel slow.
- Too small: the CPU spends a big share of its time on context switches.
A common rule of thumb is that most CPU bursts (around 80%) should finish within one quantum.

With n ready processes and quantum q, no process waits more than (n - 1) x q before its next turn.

Priority scheduling always runs the highest priority ready process. Its classic problem is starvation: a low priority process may never run. The fix is aging, which slowly raises the priority of processes that have waited a long time.

Interview tip: the Linux scheduler is not plain RR. CFS ran the task with the smallest virtual runtime, and since Linux 6.6 EEVDF picks the eligible task with the earliest virtual deadline. Both weight tasks by their nice value.`,
            quizzes: [
              {
                question: 'In Round Robin, what happens if the time quantum is made very large?',
                options: ['Context switch overhead explodes', 'It behaves like SJF', 'It behaves like FCFS', 'Every process starves'],
                correct_answer: 'It behaves like FCFS',
                explanation: 'If no process ever uses up its quantum, nothing is preempted and the order is plain arrival order.',
              },
              {
                question: 'What is the standard fix for starvation in priority scheduling?',
                options: ['Aging', 'A bigger time quantum', 'Paging', 'Running low priorities with FCFS'],
                correct_answer: 'Aging',
                explanation: 'Aging raises the priority of processes the longer they wait, so they eventually run.',
              },
              {
                question: 'Round Robin with 5 ready processes and a 20 ms quantum: what is the longest a process waits for its next turn (ignoring switch cost)?',
                options: ['20 ms', '80 ms', '100 ms', '120 ms'],
                correct_answer: '80 ms',
                explanation: 'It waits for the other 4 processes to use one quantum each: (5 - 1) x 20 = 80 ms.',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    title: 'Deadlock in a Payment Service',
    description:
      'Two workers lock the same account rows in opposite order and the service hangs. Diagnose and fix it like an OS deadlock.',
    difficulty: 'Medium',
    modules: [
      {
        title: 'Deadlock Conditions and Resource Graphs',
        description: 'The four Coffman conditions and how to spot a cycle.',
        difficulty: 'Medium',
        order_number: 1,
        lessons: [
          {
            title: 'The four Coffman conditions',
            order_number: 1,
            explanation: `A deadlock is a set of processes where each one waits for a resource held by another process in the set, so none of them can ever continue.

It can only happen if all four conditions hold at the same time:
1. Mutual exclusion: at least one resource can be held by only one process at a time.
2. Hold and wait: a process holds at least one resource while waiting for another.
3. No preemption: a resource cannot be taken away, the holder has to release it.
4. Circular wait: there is a cycle P1 -> P2 -> ... -> Pn -> P1 where each process waits for a resource held by the next one.

Break any one condition and deadlock becomes impossible.

Backend example: worker A locks account row 1 then row 2, worker B locks row 2 then row 1. If each gets its first lock, both wait forever. That is circular wait on row locks, and the usual fix is a global lock order (always lock the lower id first).`,
            quizzes: [
              {
                question: 'Which of these is NOT one of the four necessary conditions for deadlock?',
                options: ['Mutual exclusion', 'Hold and wait', 'Preemption', 'Circular wait'],
                correct_answer: 'Preemption',
                explanation: 'The condition is NO preemption. Being able to take resources away actually prevents deadlock.',
              },
              {
                question: 'Worker A locks row 1 then row 2, worker B locks row 2 then row 1. Which condition does "always lock the lower id first" remove?',
                options: ['Mutual exclusion', 'Hold and wait', 'No preemption', 'Circular wait'],
                correct_answer: 'Circular wait',
                explanation: 'With one global order nobody can hold a higher lock while waiting for a lower one, so no cycle can form.',
              },
              {
                question: 'How many of the four Coffman conditions must hold at the same time for a deadlock?',
                options: ['Any one', 'Any two', 'Any three', 'All four'],
                correct_answer: 'All four',
                explanation: 'They are all necessary. Removing any single one rules deadlock out.',
              },
            ],
          },
          {
            title: 'Resource allocation graphs',
            order_number: 2,
            explanation: `A resource allocation graph has process nodes and resource nodes.
- Request edge P -> R: P is waiting for R.
- Assignment edge R -> P: an instance of R is held by P.

If every resource has a single instance, a cycle in the graph means deadlock and no cycle means no deadlock.

If resources have several instances, a cycle means deadlock is possible but not certain. A process outside the cycle may release an instance and break it.

Detection in practice: the OS or database builds a wait-for graph (processes only, P -> Q when P waits on something Q holds) and looks for cycles. PostgreSQL runs this check when a lock wait lasts longer than deadlock_timeout (1 s by default) and aborts one of the transactions with a "deadlock detected" error.`,
            quizzes: [
              {
                question: 'Every resource has exactly one instance and the resource allocation graph has a cycle. What can you conclude?',
                options: ['Deadlock exists', 'Deadlock is possible but not certain', 'There is no deadlock', 'The system is in a safe state'],
                correct_answer: 'Deadlock exists',
                explanation: 'With single instance resources a cycle is both necessary and sufficient for deadlock.',
              },
              {
                question: 'In a resource allocation graph, what does an edge from resource R to process P mean?',
                options: ['P is requesting R', 'R is assigned to (held by) P', 'P has released R', 'R is free'],
                correct_answer: 'R is assigned to (held by) P',
                explanation: 'Assignment edges point from the resource to the holder. Request edges point from the process to the resource.',
              },
            ],
          },
        ],
      },
      {
        title: 'Prevention, Avoidance and Recovery',
        description: "Banker's algorithm, safe states and picking a victim.",
        difficulty: 'Medium',
        order_number: 2,
        lessons: [
          {
            title: "Banker's algorithm and safe states",
            order_number: 1,
            explanation: `Avoidance means checking every request and only granting it if the system stays in a safe state.

Safe state: there is at least one order (a safe sequence) in which every process can get its maximum remaining need and finish. Unsafe does not mean deadlocked, it means deadlock is possible.

Banker's algorithm keeps, for each process: Allocation (what it holds), Max (the most it may ask for) and Need = Max - Allocation. The system also tracks Available.

Safety check:
1. Work = Available.
2. Find a process whose Need <= Work. Pretend it finishes: Work = Work + its Allocation.
3. Repeat. If every process can finish, the state is safe.

Example with one resource type, 12 tape drives:
- P0 holds 5, max 10 (need 5)
- P1 holds 2, max 4 (need 2)
- P2 holds 2, max 9 (need 7)
Available = 12 - 9 = 3. P1 can finish (2 <= 3), Work = 5. Then P0 (5 <= 5), Work = 10. Then P2 (7 <= 10). Safe sequence: P1, P0, P2.`,
            quizzes: [
              {
                question: "In the Banker's algorithm, how is Need calculated?",
                options: ['Max - Allocation', 'Available - Allocation', 'Max + Allocation', 'Allocation - Available'],
                correct_answer: 'Max - Allocation',
                explanation: 'Need is how much more a process may still request before it can finish.',
              },
              {
                question: '12 drives in total. P0 holds 5 (max 10), P1 holds 2 (max 4), P2 holds 2 (max 9). Which is a safe sequence?',
                options: ['P0, P1, P2', 'P1, P0, P2', 'P2, P1, P0', 'No safe sequence exists'],
                correct_answer: 'P1, P0, P2',
                explanation: 'Only 3 drives are free, so only P1 (need 2) can go first. When it finishes Work is 3 + 2 = 5, enough for P0 (need 5), and then 10, enough for P2 (need 7).',
              },
              {
                question: 'What does it mean when the system is in an unsafe state?',
                options: [
                  'The system is already deadlocked',
                  'The OS must kill a process right now',
                  'No process can ever finish',
                  'Deadlock is possible but has not necessarily happened',
                ],
                correct_answer: 'Deadlock is possible but has not necessarily happened',
                explanation: 'Unsafe only means the OS can no longer guarantee that every process will finish.',
              },
            ],
          },
          {
            title: 'Recovering from a deadlock',
            order_number: 2,
            explanation: `If you allow deadlocks and detect them, you still need a way out.

1. Terminate processes: abort every deadlocked process (simple but expensive), or abort one at a time and rerun detection after each.
2. Preempt resources: take a resource away from a victim, roll the victim back to a safe point and restart it later.

Picking the victim: prefer the one that is cheapest to redo. Look at how long it has run, how close it is to finishing, how many resources it holds and whether its work can be rolled back cleanly.

Avoid starvation: if the same process is always picked as the victim it never finishes. Count its rollbacks and include that count in the cost.

Preemption only works for resources whose state can be saved and restored (CPU, memory pages, a print job that is still in the spool). It does not work for something like a page that is half printed.`,
            quizzes: [
              {
                question: 'When picking a deadlock victim, which process is usually the best choice?',
                options: [
                  'The one closest to finishing',
                  'The one that has run the longest',
                  'The one that is cheapest to roll back and restart',
                  'Always the one with the lowest PID',
                ],
                correct_answer: 'The one that is cheapest to roll back and restart',
                explanation: 'Victim selection is about minimising the work you throw away.',
              },
              {
                question: 'How do you stop the same process from being picked as the victim every time?',
                options: [
                  'Include the number of rollbacks in the cost',
                  'Always kill the newest process',
                  'Disable preemption',
                  'Increase the time quantum',
                ],
                correct_answer: 'Include the number of rollbacks in the cost',
                explanation: 'Each rollback makes the process more expensive to pick again, which prevents starvation.',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    title: 'Memory Pressure on a Build Server',
    description:
      'Parallel builds push the machine into heavy paging. Walk through virtual memory, page replacement and thrashing.',
    difficulty: 'Hard',
    modules: [
      {
        title: 'Paging and Address Translation',
        description: 'Pages, frames, page tables, the TLB and page faults.',
        difficulty: 'Hard',
        order_number: 1,
        lessons: [
          {
            title: 'Pages, frames and page tables',
            order_number: 1,
            explanation: `Paging splits a process's virtual address space into fixed size pages and physical memory into frames of the same size (4 KB is the usual default on x86-64).

A virtual address is split into a page number and an offset. The page table maps page number -> frame number, and the offset is copied as is.

Example with 4 KB pages (2^12 bytes) and virtual address 0x3A7F:
- Offset = low 12 bits = 0xA7F.
- Page number = 0x3A7F >> 12 = 3.
If the page table maps page 3 to frame 7, the physical address is 7 x 4096 + 0xA7F = 0x7A7F.

Paging removes external fragmentation (any free frame fits any page). It still has internal fragmentation: on average about half a page is wasted at the end of each region.

The TLB is a small cache of recent page -> frame translations. A TLB hit avoids walking the page table in memory, which matters because x86-64 uses a 4 level (or 5 level) page table.`,
            quizzes: [
              {
                question: 'With 4 KB pages, which page number does virtual address 0x3A7F fall in?',
                options: ['0', '3', '10', '0xA7F'],
                correct_answer: '3',
                explanation: 'Drop the low 12 offset bits: 0x3A7F >> 12 = 3. The offset is 0xA7F.',
              },
              {
                question: 'Paging eliminates which problem?',
                options: ['Page faults', 'Internal fragmentation', 'External fragmentation', 'TLB misses'],
                correct_answer: 'External fragmentation',
                explanation: 'Every frame is the same size, so any free frame can hold any page. Internal fragmentation is still there.',
              },
              {
                question: 'What does the TLB cache?',
                options: [
                  'Results of recent instructions',
                  'Recently used disk blocks',
                  'The ready queue',
                  'Recent virtual page to physical frame translations',
                ],
                correct_answer: 'Recent virtual page to physical frame translations',
                explanation: 'It saves a page table walk on every memory access that hits.',
              },
            ],
          },
          {
            title: 'Page faults and demand paging',
            order_number: 2,
            explanation: `With demand paging a page is only loaded when it is first touched. Touching a page that is not in memory triggers a page fault:
1. The MMU finds the page table entry marked not present and traps into the kernel.
2. The kernel checks that the access is valid (if not, the process gets SIGSEGV).
3. It finds a free frame, or evicts a victim page (writing it back first if it is dirty).
4. It reads the page from disk or swap into the frame.
5. It updates the page table and restarts the faulting instruction.

A minor fault is one where the page is already in memory (for example in the page cache or shared with another process) and only the mapping is missing. A major fault needs disk I/O and is far more expensive.

Effective access time with fault rate p: EAT = (1 - p) x memory access time + p x page fault time. With 100 ns memory and an 8 ms fault service time, even p = 1/1000 gives about 8.1 microseconds per access, roughly 80 times slower.`,
            quizzes: [
              {
                question: 'What is the difference between a minor and a major page fault?',
                options: [
                  'A major fault needs disk I/O, a minor one only fixes the mapping',
                  'A minor fault kills the process',
                  'A major fault can only happen in kernel mode',
                  'There is no difference',
                ],
                correct_answer: 'A major fault needs disk I/O, a minor one only fixes the mapping',
                explanation: 'Minor faults find the page already in RAM. Major faults wait on the disk.',
              },
              {
                question: 'What happens to the faulting instruction after the kernel loads the missing page?',
                options: ['It is skipped', 'It is restarted', 'The process is terminated', 'It moves to another CPU'],
                correct_answer: 'It is restarted',
                explanation: 'The instruction runs again from the start, this time with the page present.',
              },
            ],
          },
        ],
      },
      {
        title: 'Page Replacement and Thrashing',
        description: 'FIFO, LRU, Optimal and what happens when RAM runs out.',
        difficulty: 'Hard',
        order_number: 2,
        lessons: [
          {
            title: 'FIFO, LRU and Optimal',
            order_number: 1,
            explanation: `When no frame is free, the kernel has to evict a page.

- FIFO: evict the page that has been in memory the longest. Easy, but it can evict hot pages and it suffers from Belady's anomaly (more frames can give more faults).
- Optimal (OPT): evict the page that will not be used for the longest time. Lowest possible fault count, but it needs to know the future, so it is only used as a benchmark.
- LRU: evict the page that has not been used for the longest time. A good approximation of OPT with no Belady's anomaly. Exact LRU is expensive in hardware, so kernels use approximations such as the clock (second chance) algorithm with reference bits.

Worked example with 3 frames and the reference string
7 0 1 2 0 3 0 4 2 3 0 3 2 1 2 0 1 7 0 1
- FIFO: 15 faults
- LRU: 12 faults
- OPT: 9 faults`,
            quizzes: [
              {
                question: "Which page replacement algorithm can show Belady's anomaly?",
                options: ['FIFO', 'LRU', 'Optimal', 'None of them'],
                correct_answer: 'FIFO',
                explanation: 'LRU and OPT are stack algorithms, so adding frames never increases their faults. FIFO is not.',
              },
              {
                question: 'Why is the Optimal algorithm not used in real kernels?',
                options: [
                  'It only works with segmentation',
                  "It causes Belady's anomaly",
                  'It needs a 64-bit CPU',
                  'It needs to know future page references',
                ],
                correct_answer: 'It needs to know future page references',
                explanation: 'OPT is a yardstick to compare real algorithms against.',
              },
              {
                question: 'With 3 frames and the reference string 7 0 1 2 0 3 0 4 2 3 0 3 2 1 2 0 1 7 0 1, how many page faults does LRU cause?',
                options: ['9', '12', '15', '20'],
                correct_answer: '12',
                explanation: 'LRU gives 12 faults here. FIFO gives 15 and OPT gives 9.',
              },
            ],
          },
          {
            title: 'Thrashing and the working set',
            order_number: 2,
            explanation: `Thrashing is when processes spend more time paging than executing. It happens when the combined working sets of the running processes are bigger than physical memory, so every process keeps faulting in pages that another process just evicted.

Symptom: CPU utilisation drops while the paging disk is busy. A naive scheduler sees low CPU use and admits more processes, which makes it worse.

Working set model: the working set of a process is the set of pages it referenced in its last delta references. If the total working set size is bigger than the available frames, suspend (swap out) some processes until it fits.

Page fault frequency (PFF) control does the same with a feedback loop: if a process faults too often, give it more frames; if it faults rarely, take some away.

Build server fix: lower the number of parallel jobs (make -j) so the compilers' combined working sets fit in RAM. On a 16 GB box, 32 compiler jobs that each need 1 GB will usually finish later than 12 jobs.`,
            quizzes: [
              {
                question: 'During thrashing, what do CPU utilisation and disk activity usually look like?',
                options: [
                  'CPU low, paging disk very busy',
                  'CPU high, disk idle',
                  'Both idle',
                  'Both at 100% with throughput going up',
                ],
                correct_answer: 'CPU low, paging disk very busy',
                explanation: 'Processes are stuck waiting for pages, so the CPU idles while the disk is saturated.',
              },
              {
                question: 'A build server thrashes during a parallel build. What is the right fix?',
                options: [
                  'Increase the time quantum',
                  'Add more parallel jobs to use the idle CPU',
                  'Reduce the number of parallel jobs so the working sets fit in RAM',
                  'Turn off the TLB',
                ],
                correct_answer: 'Reduce the number of parallel jobs so the working sets fit in RAM',
                explanation: 'Fewer jobs means fewer competing working sets, so pages stop getting evicted under each other.',
              },
            ],
          },
        ],
      },
    ],
  },
];

// Deadlock Rescue renders three fixed buttons: terminate_a, terminate_b and preempt_printer,
// so correct_action_id must be one of those. Levels are ordered by level_name.
const deadlockActions = [
  { id: 'terminate_a', label: 'Terminate process A' },
  { id: 'terminate_b', label: 'Terminate process B' },
  { id: 'preempt_printer', label: 'Preempt the printer' },
];

export const deadlockLevels = [
  {
    level_name: 'Level 1 - Payroll Print',
    description:
      'Process A is halfway through printing payroll cheques and now wants the disk to write its log. Process B is a report job that started 2 seconds ago. It holds the disk and waits for the printer.',
    resource_graph: `A ==holds==> PRINTER   (cheques half printed)
A --waits--> DISK
B ==holds==> DISK      (started 2s ago)
B --waits--> PRINTER

cycle: A -> DISK -> B -> PRINTER -> A`,
    actions: deadlockActions,
    correct_action_id: 'terminate_b',
    explanation:
      'Kill B. It has done almost no work, so it is the cheapest victim, and killing it frees the disk for A. The printer cannot be taken away mid job without ruining the cheques, and killing A throws away the most work.',
  },
  {
    level_name: 'Level 2 - Office Scanner',
    description:
      'Process B has been printing a 500 page manual for two hours and needs the scanner for the signed last page. Process A is a photocopy job that started 3 seconds ago. It holds the scanner and waits for the printer.',
    resource_graph: `A ==holds==> SCANNER   (started 3s ago)
A --waits--> PRINTER
B ==holds==> PRINTER   (page 480 of 500)
B --waits--> SCANNER

cycle: A -> PRINTER -> B -> SCANNER -> A`,
    actions: deadlockActions,
    correct_action_id: 'terminate_a',
    explanation:
      'Kill A. A 3 second old copy job is trivial to redo and it frees the scanner so B can finish. Preempting the printer would wreck a print run that is almost done, and killing B throws away two hours of work.',
  },
  {
    level_name: 'Level 3 - Spooled Output',
    description:
      'A and B are long simulations, 4 and 5 hours in. A holds the printer but its job is still in the spool, nothing printed yet, and A waits for the GPU. B holds the GPU and waits for the printer.',
    resource_graph: `A ==holds==> PRINTER   (job still in spool)
A --waits--> GPU
B ==holds==> GPU
B --waits--> PRINTER

cycle: A -> GPU -> B -> PRINTER -> A`,
    actions: deadlockActions,
    correct_action_id: 'preempt_printer',
    explanation:
      'Preempt the printer. A only has a spooled job, so it can be put back in the queue and printed later without losing anything. B gets the printer, finishes and releases the GPU, then A carries on. Killing either process wastes hours of work.',
  },
];

// Cycle Master checks the clicked order against correct_order exactly, so every level
// has one right answer. processes use { id, burst, arrival } in ms.
export const schedulingLevels = [
  {
    title: 'FCFS: login burst',
    algorithm_type: 'FCFS (non-preemptive)',
    description:
      'Four login requests hit a single core. Schedule them First Come First Served. Times are in ms.',
    processes: [
      { id: 'P3', burst: 8, arrival: 2 },
      { id: 'P1', burst: 5, arrival: 0 },
      { id: 'P4', burst: 6, arrival: 3 },
      { id: 'P2', burst: 3, arrival: 1 },
    ],
    correct_order: ['P1', 'P2', 'P3', 'P4'],
    explanation:
      'FCFS runs strictly by arrival: P1, P2, P3, P4. Waiting times are 0, 4, 6 and 13 ms, so the average is 5.75 ms.',
  },
  {
    title: 'SJF: batch at time zero',
    algorithm_type: 'SJF (non-preemptive)',
    description: 'All four batch jobs arrive at time 0. Schedule them with non-preemptive Shortest Job First.',
    processes: [
      { id: 'P1', burst: 6, arrival: 0 },
      { id: 'P2', burst: 8, arrival: 0 },
      { id: 'P3', burst: 7, arrival: 0 },
      { id: 'P4', burst: 3, arrival: 0 },
    ],
    correct_order: ['P4', 'P1', 'P3', 'P2'],
    explanation:
      'Shortest burst first: P4 (3), P1 (6), P3 (7), P2 (8). Waiting times are 0, 3, 9 and 16 ms, average 7 ms. Plain FCFS order would average 10.25 ms.',
  },
  {
    title: 'SJF: staggered arrivals',
    algorithm_type: 'SJF (non-preemptive)',
    description:
      'Jobs arrive over time. When the CPU frees up, run the shortest job that has already arrived. Ties go to the earlier arrival.',
    processes: [
      { id: 'P1', burst: 7, arrival: 0 },
      { id: 'P2', burst: 4, arrival: 2 },
      { id: 'P3', burst: 1, arrival: 4 },
      { id: 'P4', burst: 4, arrival: 5 },
    ],
    correct_order: ['P1', 'P3', 'P2', 'P4'],
    explanation:
      'Only P1 is there at t=0, so it runs until t=7. By then P2, P3 and P4 have all arrived: P3 (1 ms) goes first, then P2 and P4 tie at 4 ms and P2 arrived first. Average waiting time is 4 ms.',
  },
];

// Memory Grid and Memory Allocation both read these. Blocks are fixed partitions
// (one process per block). strategy_type must be exactly 'First Fit', 'Best Fit'
// or 'Worst Fit' because memory-allocation/page.jsx switches on that text.
// solution maps process id -> block id when the queue is allocated in order.
export const memoryLevels = [
  {
    title: 'First Fit: boot the web stack',
    level_name: 'Level 1 - Web Stack',
    strategy_type: 'First Fit',
    blocks: [
      { id: 1, size: 100 },
      { id: 2, size: 500 },
      { id: 3, size: 200 },
      { id: 4, size: 300 },
      { id: 5, size: 600 },
    ],
    processes: [
      { id: 1, name: 'nginx', size: 212 },
      { id: 2, name: 'postgres', size: 417 },
      { id: 3, name: 'redis', size: 112 },
    ],
    solution: { 1: 2, 2: 5, 3: 3 },
  },
  {
    title: 'Best Fit: build agents',
    level_name: 'Level 2 - Build Agents',
    strategy_type: 'Best Fit',
    blocks: [
      { id: 1, size: 100 },
      { id: 2, size: 500 },
      { id: 3, size: 200 },
      { id: 4, size: 300 },
      { id: 5, size: 600 },
    ],
    processes: [
      { id: 1, name: 'compiler', size: 212 },
      { id: 2, name: 'linker', size: 417 },
      { id: 3, name: 'tests', size: 112 },
      { id: 4, name: 'packager', size: 426 },
    ],
    solution: { 1: 4, 2: 2, 3: 3, 4: 5 },
  },
  {
    title: 'Worst Fit: nightly batch',
    level_name: 'Level 3 - Nightly Batch',
    strategy_type: 'Worst Fit',
    blocks: [
      { id: 1, size: 400 },
      { id: 2, size: 250 },
      { id: 3, size: 700 },
      { id: 4, size: 150 },
      { id: 5, size: 300 },
    ],
    processes: [
      { id: 1, name: 'etl', size: 120 },
      { id: 2, name: 'report', size: 280 },
      { id: 3, name: 'backup', size: 90 },
    ],
    solution: { 1: 3, 2: 1, 3: 5 },
  },
];

// os_challenges_tasks rows. SpeedRun compares the typed text with correct_command exactly.
// Protocol Fall (and Kernel Duel) show options_json as A/B/C and correct_command is the key.
export const osTasks = [
  { category: 'speed-run', sort_order: 1, task_description: 'Print the current working directory', correct_command: 'pwd', xp_reward: 100, feedback_text: 'pwd prints the absolute path of the current directory.' },
  { category: 'speed-run', sort_order: 2, task_description: 'Show the release of the running kernel', correct_command: 'uname -r', xp_reward: 100, feedback_text: 'uname -r prints only the kernel release.' },
  { category: 'speed-run', sort_order: 3, task_description: 'Show disk usage of mounted filesystems in human readable units', correct_command: 'df -h', xp_reward: 150, feedback_text: 'df reports filesystem usage and -h prints sizes like 20G.' },
  { category: 'speed-run', sort_order: 4, task_description: 'List every process on the system in BSD style (a, u, x)', correct_command: 'ps aux', xp_reward: 150, feedback_text: 'ps aux shows all processes with user and resource columns.' },
  { category: 'speed-run', sort_order: 5, task_description: 'Follow app.log live as new lines are written', correct_command: 'tail -f app.log', xp_reward: 200, feedback_text: 'tail -f keeps the file open and prints new lines as they arrive.' },
  {
    category: 'protocol-fall',
    sort_order: 1,
    task_description: 'Which of these is NOT a necessary condition for deadlock?',
    options_json: { A: 'Mutual exclusion', B: 'Preemption', C: 'Circular wait' },
    correct_command: 'B',
    xp_reward: 100,
    feedback_text: 'The conditions are mutual exclusion, hold and wait, NO preemption and circular wait.',
  },
  {
    category: 'protocol-fall',
    sort_order: 2,
    task_description: 'A page fault happens when a process...',
    options_json: { A: 'Touches a page that is not in RAM', B: 'Divides by zero', C: 'Uses up its time slice' },
    correct_command: 'A',
    xp_reward: 100,
    feedback_text: 'The page is not present, so the kernel loads it and restarts the instruction.',
  },
  {
    category: 'protocol-fall',
    sort_order: 3,
    task_description: 'Which call creates a new process on UNIX?',
    options_json: { A: 'exec()', B: 'fork()', C: 'wait()' },
    correct_command: 'B',
    xp_reward: 100,
    feedback_text: 'fork() clones the caller. exec() replaces the program inside the same process.',
  },
  {
    category: 'protocol-fall',
    sort_order: 4,
    task_description: 'Round Robin with a huge time quantum behaves like...',
    options_json: { A: 'SJF', B: 'Priority scheduling', C: 'FCFS' },
    correct_command: 'C',
    xp_reward: 100,
    feedback_text: 'If nobody uses up the quantum, nothing gets preempted and RR turns into FCFS.',
  },
  {
    category: 'protocol-fall',
    sort_order: 5,
    task_description: 'Thrashing is mostly caused by...',
    options_json: { A: 'Working sets bigger than RAM', B: 'A small time quantum', C: 'Disk fragmentation' },
    correct_command: 'A',
    xp_reward: 100,
    feedback_text: 'When the active pages do not fit in memory, processes keep evicting each other.',
  },
];
