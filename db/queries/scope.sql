SELECT d.dept_id,
       d.name AS department,
       e.scope,
       COUNT(*) AS record_count,
       ROUND(AVG(e.value_kgco2), 2) AS avg_emission_kg,
       SUM(e.value_kgco2) AS total_emission_kg
FROM emission_records e
JOIN departments d ON d.dept_id = e.dept_id
WHERE e.recorded_at >= DATE_FORMAT(CURRENT_DATE, '%Y-01-01')
  AND (? IS NULL OR d.dept_id = ?)
GROUP BY d.dept_id, d.name, e.scope
HAVING SUM(e.value_kgco2) > 0
ORDER BY total_emission_kg DESC;
