SELECT d.name AS department,
       d.emission_cap,
       COALESCE(SUM(e.value_kgco2), 0) AS ytd_emissions,
       GREATEST(d.emission_cap - COALESCE(SUM(e.value_kgco2), 0), 0) AS remaining_kg,
       ROUND(COALESCE(SUM(e.value_kgco2), 0) / NULLIF(d.emission_cap, 0) * 100, 1) AS utilisation_pct,
       CASE WHEN COALESCE(SUM(e.value_kgco2), 0) > d.emission_cap
            THEN 'Non-Compliant' ELSE 'Compliant' END AS status
FROM departments d
LEFT JOIN emission_records e
  ON e.dept_id = d.dept_id
 AND e.recorded_at >= DATE_FORMAT(CURRENT_DATE, '%Y-01-01')
WHERE (? IS NULL OR d.dept_id = ?)
GROUP BY d.dept_id, d.name, d.emission_cap
ORDER BY utilisation_pct DESC, department ASC;
