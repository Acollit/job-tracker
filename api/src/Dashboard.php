<?php

declare(strict_types=1);

final class Dashboard
{
    public function __construct(private PDO $pdo, private ApplicationRepository $repository)
    {
    }

    /**
     * @return array<string, mixed>
     */
    public function build(int $userId): array
    {
        $applications = $this->repository->fetchAll($userId);
        $historyByApplication = $this->historyForUser($userId);

        $utc = new DateTimeZone('UTC');
        $today = new DateTimeImmutable('today', $utc);
        $todayTs = $today->getTimestamp();

        $byStatus = array_fill_keys(Validator::STATUSES, 0);
        $funnel = array_fill_keys(['found', 'applied', 'test', 'screening', 'interview', 'offer'], 0);
        $sourceStats = [];
        $weeklyCounts = [];
        for ($i = 7; $i >= 0; $i--) {
            $weekStart = $today->modify('monday this week')->modify("-{$i} weeks")->format('Y-m-d');
            $weeklyCounts[$weekStart] = 0;
        }

        $respondedCount = 0;
        $offersEver = 0;
        $interviewsEver = 0;
        $responseDays = [];
        $attention = [];

        foreach ($applications as $application) {
            $status = (string) $application['status'];
            if (isset($byStatus[$status])) {
                $byStatus[$status]++;
            }

            $history = $historyByApplication[$application['id']] ?? [];
            $reached = [];
            foreach ($history as $event) {
                $reached[(string) $event['toStatus']] = true;
            }
            $reached[$status] = true;

            $reachedApplied = $this->reachedAny($reached, ['applied', 'test', 'screening', 'interview', 'offer']);
            $reachedTest = $this->reachedAny($reached, ['test', 'screening', 'interview', 'offer']);
            $reachedScreening = $this->reachedAny($reached, ['screening', 'interview', 'offer']);
            $reachedInterview = $this->reachedAny($reached, ['interview', 'offer']);
            $reachedOffer = isset($reached['offer']);
            $responded = $this->reachedAny($reached, ['test', 'screening', 'interview', 'offer', 'rejected']);

            // «Найдено» — все добавленные отклики; дальше — кумулятивно достигнутые этапы.
            $funnel['found']++;
            if ($reachedApplied) {
                $funnel['applied']++;
            }
            if ($reachedTest) {
                $funnel['test']++;
            }
            if ($reachedScreening) {
                $funnel['screening']++;
            }
            if ($reachedInterview) {
                $funnel['interview']++;
                $interviewsEver++;
            }
            if ($reachedOffer) {
                $funnel['offer']++;
                $offersEver++;
            }

            if ($reachedApplied && $responded) {
                $respondedCount++;
                $appliedAt = $this->firstEventTime($history, ['applied']);
                if ($appliedAt === null && $application['appliedAt'] !== null) {
                    $appliedAt = strtotime($application['appliedAt'] . ' 00:00:00 UTC');
                }
                if ($appliedAt === null) {
                    $appliedAt = strtotime((string) $application['createdAt']);
                }
                $responseAt = $this->firstEventTime($history, ['test', 'screening', 'interview', 'offer', 'rejected']);
                if ($appliedAt !== null && $responseAt !== null) {
                    $responseDays[] = max(0.0, ($responseAt - $appliedAt) / 86400);
                }
            }

            $activityDate = $application['appliedAt'] !== null
                ? (string) $application['appliedAt']
                : substr((string) $application['createdAt'], 0, 10);
            $weekStart = (new DateTimeImmutable($activityDate, $utc))->modify('monday this week')->format('Y-m-d');
            if (array_key_exists($weekStart, $weeklyCounts)) {
                $weeklyCounts[$weekStart]++;
            }

            $sourceName = $application['source'] !== '' ? (string) $application['source'] : 'Не указан';
            if (!isset($sourceStats[$sourceName])) {
                $sourceStats[$sourceName] = ['source' => $sourceName, 'total' => 0, 'responded' => 0, 'offers' => 0];
            }
            $sourceStats[$sourceName]['total']++;
            if ($responded) {
                $sourceStats[$sourceName]['responded']++;
            }
            if ($reachedOffer) {
                $sourceStats[$sourceName]['offers']++;
            }

            if (
                in_array($status, ApplicationRepository::ACTIVE_STATUSES, true)
                && $application['nextActionAt'] !== null
            ) {
                $nextTs = strtotime($application['nextActionAt'] . ' 00:00:00 UTC');
                if ($nextTs !== false) {
                    $daysUntil = (int) round(($nextTs - $todayTs) / 86400);
                    if ($daysUntil <= 3) {
                        $attention[] = [
                            'id' => $application['id'],
                            'company' => $application['company'],
                            'position' => $application['position'],
                            'status' => $status,
                            'nextActionAt' => $application['nextActionAt'],
                            'nextActionNote' => $application['nextActionNote'],
                            'daysUntil' => $daysUntil,
                        ];
                    }
                }
            }
        }

        usort($attention, static function (array $a, array $b): int {
            return [$a['nextActionAt'], $a['id']] <=> [$b['nextActionAt'], $b['id']];
        });

        $funnelLabels = [
            'found' => 'Добавлено',
            'applied' => 'Отклик отправлен',
            'test' => 'Тестовое',
            'screening' => 'Скрининг',
            'interview' => 'Интервью',
            'offer' => 'Оффер',
        ];
        $funnelList = [];
        foreach ($funnelLabels as $stage => $label) {
            $funnelList[] = ['stage' => $stage, 'label' => $label, 'count' => $funnel[$stage]];
        }

        $appliedTotal = $funnel['applied'];
        $percent = static fn (int $part): float => $appliedTotal > 0 ? round($part / $appliedTotal * 100, 1) : 0.0;

        $weekly = [];
        foreach ($weeklyCounts as $weekStart => $count) {
            $weekly[] = ['weekStart' => $weekStart, 'count' => $count];
        }

        $sources = array_values($sourceStats);
        usort($sources, static function (array $a, array $b): int {
            return [$b['total'], mb_strtolower($a['source'])] <=> [$a['total'], mb_strtolower($b['source'])];
        });

        $recent = $applications;
        usort($recent, static function (array $a, array $b): int {
            return [(string) $b['updatedAt'], $b['id']] <=> [(string) $a['updatedAt'], $a['id']];
        });
        $recent = array_slice($recent, 0, 5);

        $activeCount = 0;
        foreach (ApplicationRepository::ACTIVE_STATUSES as $activeStatus) {
            $activeCount += $byStatus[$activeStatus];
        }

        return [
            'totals' => [
                'total' => count($applications),
                'active' => $activeCount,
                'applied' => $appliedTotal,
                'responded' => $respondedCount,
                'offers' => $byStatus['offer'],
                'rejected' => $byStatus['rejected'],
                'withdrawn' => $byStatus['withdrawn'],
            ],
            'byStatus' => $byStatus,
            'funnel' => $funnelList,
            'conversion' => [
                'responseRate' => $percent($respondedCount),
                'interviewRate' => $percent($interviewsEver),
                'offerRate' => $percent($offersEver),
            ],
            'responseTime' => [
                'averageDays' => $responseDays === [] ? null : round(array_sum($responseDays) / count($responseDays), 1),
                'sampleSize' => count($responseDays),
            ],
            'weekly' => $weekly,
            'sources' => $sources,
            'attention' => $attention,
            'recent' => $recent,
        ];
    }

    /**
     * @param array<string, bool> $reached
     * @param list<string> $statuses
     */
    private function reachedAny(array $reached, array $statuses): bool
    {
        foreach ($statuses as $status) {
            if (isset($reached[$status])) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param list<array<string, mixed>> $history
     * @param list<string> $statuses
     */
    private function firstEventTime(array $history, array $statuses): ?int
    {
        foreach ($history as $event) {
            if (in_array($event['toStatus'], $statuses, true)) {
                $time = strtotime((string) $event['changedAt']);

                return $time === false ? null : $time;
            }
        }

        return null;
    }

    /**
     * @return array<int, list<array<string, mixed>>>
     */
    private function historyForUser(int $userId): array
    {
        $statement = $this->pdo->prepare(
            'SELECT h.application_id, h.to_status, h.changed_at
             FROM status_history h
             JOIN applications a ON a.id = h.application_id
             WHERE a.user_id = ?
             ORDER BY h.changed_at ASC, h.id ASC'
        );
        $statement->execute([$userId]);

        $grouped = [];
        foreach ($statement->fetchAll() as $row) {
            $grouped[(int) $row['application_id']][] = [
                'toStatus' => (string) $row['to_status'],
                'changedAt' => (string) $row['changed_at'],
            ];
        }

        return $grouped;
    }
}
