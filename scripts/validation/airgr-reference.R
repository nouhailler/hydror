# Cas de référence airGR pour le recoupement de GR4J HydroR (V6).
#
# Utilisation (R ≥ 4, package airGR installé, ici 1.7.9 compilé depuis ses sources) :
#   Rscript scripts/validation/airgr-reference.R <dossier de sortie> <dossier des forçages GHCN> [fixture.json]
# Le dossier GHCN contient les forcage_<station>.csv préparés par scripts/validation/gr4j-reel.mts.
# Sorties : <cas>.csv (sorties journalières de RunModel_GR4J), <cas>_forcing.csv, <cas>.json (métadonnées),
# calage_L0123001_<critère>.json ; si un troisième argument est donné, extrait réduit pour le test
# de non-régression src/__tests__/fixtures/airgr/gr4j-airgr-1.7.9.json.
# Comparaison : npx tsx scripts/validation/airgr-recoupement.mts <dossier de sortie>
suppressPackageStartupMessages(library(airGR))
args <- commandArgs(trailingOnly = TRUE)
outdir <- args[1]; ghcn <- args[2]; fixture <- if (length(args) >= 3) args[3] else NA
dir.create(outdir, showWarnings = FALSE, recursive = TRUE)
cat("airGR", as.character(packageVersion("airGR")), "\n")
write_case <- function(name, dates, P, E, param, iwu, irun, ini = c(0.3, 0.5, NA, NA)) {
  inp <- CreateInputsModel(RunModel_GR4J, DatesR = dates, Precip = P, PotEvap = E)
  ro <- suppressWarnings(CreateRunOptions(RunModel_GR4J, InputsModel = inp, IndPeriod_WarmUp = iwu,
    IndPeriod_Run = irun, IniResLevels = ini, Outputs_Sim = "all"))
  out <- RunModel_GR4J(inp, ro, Param = param)
  df <- data.frame(date = format(out$DatesR, "%Y-%m-%d"), P = out$Precip, E = out$PotEvap,
    Prod = out$Prod, Rout = out$Rout, AE = out$AE, Perc = out$Perc, PR = out$PR,
    Exch = out$Exch, AExch = out$AExch, QR = out$QR, QD = out$QD, Qsim = out$Qsim)
  write.table(df, file.path(outdir, paste0(name, ".csv")), sep = ";", row.names = FALSE, quote = FALSE,
    col.names = TRUE)
  meta <- sprintf('{"name":"%s","x1":%.17g,"x2":%.17g,"x3":%.17g,"x4":%.17g,"warmupStart":%d,"warmupEnd":%d,"runStart":%d,"runEnd":%d,"s0":%.17g,"r0":%.17g,"nTotal":%d}',
    name, param[1], param[2], param[3], param[4], min(iwu), max(iwu), min(irun), max(irun), ini[1], ini[2], length(P))
  writeLines(meta, file.path(outdir, paste0(name, ".json")))
  # forçage complet (mise en route incluse)
  write.table(data.frame(date = format(dates, "%Y-%m-%d"), P = P, E = E), file.path(outdir, paste0(name, "_forcing.csv")),
    sep = ";", row.names = FALSE, quote = FALSE)
  cat(name, ": run", length(irun), "j, Qsim moyen", mean(out$Qsim), "\n")
  invisible(out)
}
# --- L0123001 (bassin d'exemple airGR, Blue River at Nellie, Oklahoma) ---
data(L0123001)
d <- BasinObs$DatesR
iwu <- seq(which(format(d, "%Y-%m-%d") == "1990-01-01"), which(format(d, "%Y-%m-%d") == "1990-12-31"))
irun <- seq(which(format(d, "%Y-%m-%d") == "1991-01-01"), length(d))
sets <- list(
  ex_airgr = c(257.24, 1.012, 88.23, 2.208),
  medianes = c(350, 0, 90, 1.7),
  flume = c(273.29, 0.002115, 24.589, 1.498),
  brenne = c(177.17, -1.475, 28.384, 1.753),
  extreme_petits = c(20, -8, 5, 0.6),
  extreme_grands = c(2500, 4, 800, 7.3))
for (n in names(sets)) write_case(paste0("L0123001_", n), d, BasinObs$P, BasinObs$E, sets[[n]], iwu, irun)
# états initiaux différents
write_case("L0123001_ini_vides", d, BasinObs$P, BasinObs$E, sets$ex_airgr, iwu, irun, c(0.05, 0.05, NA, NA))
write_case("L0123001_ini_pleins", d, BasinObs$P, BasinObs$E, sets$ex_airgr, iwu, irun, c(1, 1, NA, NA))
# sans mise en route (premier pas = premier jour)
write_case("L0123001_sans_miseenroute", d, BasinObs$P, BasinObs$E, sets$ex_airgr, 0L, seq_along(d))
# --- Calage airGR (Michel, critère KGE) sur L0123001 ---
inp <- CreateInputsModel(RunModel_GR4J, DatesR = d, Precip = BasinObs$P, PotEvap = BasinObs$E)
ro <- CreateRunOptions(RunModel_GR4J, InputsModel = inp, IndPeriod_WarmUp = iwu, IndPeriod_Run = irun)
for (crit in c("KGE", "NSE")) {
  fc <- if (crit == "KGE") ErrorCrit_KGE else ErrorCrit_NSE
  ic <- CreateInputsCrit(fc, InputsModel = inp, RunOptions = ro, Obs = BasinObs$Qmm[irun])
  co <- CreateCalibOptions(RunModel_GR4J, FUN_CALIB = Calibration_Michel)
  t0 <- Sys.time()
  cal <- Calibration_Michel(inp, ro, ic, co, FUN_MOD = RunModel_GR4J, verbose = FALSE)
  dt <- as.numeric(Sys.time() - t0, units = "secs")
  cat(sprintf('CALAGE %s param=%s crit=%.6f n_runs=%d temps=%.2fs\n', crit, paste(sprintf("%.6g", cal$ParamFinalR), collapse = ","),
    cal$CritFinal, cal$NRuns, dt))
  writeLines(sprintf('{"crit":"%s","x1":%.10g,"x2":%.10g,"x3":%.10g,"x4":%.10g,"value":%.10g,"nRuns":%d,"seconds":%.2f}', crit,
    cal$ParamFinalR[1], cal$ParamFinalR[2], cal$ParamFinalR[3], cal$ParamFinalR[4], cal$CritFinal, cal$NRuns, dt),
    file.path(outdir, paste0("calage_L0123001_", crit, ".json")))
}
write.table(data.frame(date = format(d, "%Y-%m-%d"), Qmm = BasinObs$Qmm), file.path(outdir, "L0123001_obs.csv"), sep = ";",
  row.names = FALSE, quote = FALSE)
# --- Bassins réels de l'étape E (forçage GHCN, paramètres calés HydroR) ---
reel <- list(J7214010 = c(273.29, 0.002115, 24.589, 1.498), J7483010 = c(191.83, -0.3734, 28.73, 3.217),
  J7353010 = c(208.21, -0.06461, 15.056, 2.23), J3413030 = c(514.42, 0.2199, 159.78, 1.348),
  K4873120 = c(177.17, -1.475, 28.384, 1.753))
for (st in names(reel)) {
  f <- read.table(file.path(ghcn, paste0("forcage_", st, ".csv")), sep = ";", header = TRUE, comment.char = "#")
  dd <- as.POSIXct(f$date, tz = "UTC")
  i0 <- which(f$date == "2001-01-01"); i1 <- which(f$date == "2001-12-31"); r0 <- which(f$date == "2002-01-01")
  write_case(paste0("reel_", st), dd, as.numeric(f$pluie), as.numeric(f$etp), reel[[st]], i0:i1, r0:nrow(f))
}

# --- Extrait pour le test de non-régression (forçage public GHCN, La Flume, 2001–2003) ---
if (!is.na(fixture)) {
  f <- read.table(file.path(ghcn, "forcage_J7214010.csv"), sep = ";", header = TRUE, comment.char = "#")
  k <- which(f$date == "2001-01-01"):which(f$date == "2002-12-31")
  f <- f[k, ]
  dd <- as.POSIXct(f$date, tz = "UTC")
  P <- as.numeric(f$pluie); E <- as.numeric(f$etp)
  iwu <- 1:365; irun <- 366:nrow(f)
  vec <- function(x) paste0("[", paste(sprintf("%.12g", x), collapse = ","), "]")
  cas <- list(
    list(id = "flume_cale", param = c(273.29, 0.002115, 24.589, 1.498), ini = c(0.3, 0.5)),
    list(id = "parametres_petits_perte_forte", param = c(20, -8, 5, 0.6), ini = c(0.3, 0.5)),
    list(id = "parametres_grands_gain", param = c(2500, 4, 800, 7.3), ini = c(1, 1)),
    list(id = "medianes_reservoirs_vides", param = c(350, 0, 90, 1.7), ini = c(0, 0)))
  js <- character(0)
  for (c in cas) {
    inp <- CreateInputsModel(RunModel_GR4J, DatesR = dd, Precip = P, PotEvap = E)
    ro <- CreateRunOptions(RunModel_GR4J, InputsModel = inp, IndPeriod_WarmUp = iwu, IndPeriod_Run = irun,
      IniResLevels = c(c$ini, NA, NA), Outputs_Sim = "all")
    o <- RunModel_GR4J(inp, ro, Param = c$param)
    js <- c(js, sprintf('{"id":"%s","params":{"x1":%.17g,"x2":%.17g,"x3":%.17g,"x4":%.17g},"s0Ratio":%.17g,"r0Ratio":%.17g,"q":%s,"s":%s,"r":%s,"exch":%s}',
      c$id, c$param[1], c$param[2], c$param[3], c$param[4], c$ini[1], c$ini[2], vec(o$Qsim), vec(o$Prod), vec(o$Rout), vec(o$AExch)))
  }
  hdr <- sprintf('{"source":"airGR %s (INRAE, GPL-2), RunModel_GR4J, Outputs_Sim = all, R %s","forcing":"NOAA GHCN-Daily FR000007130 (Rennes-Saint-Jacques), PRCP ; ETP Oudin (2005) ; domaine public ; préparation scripts/validation/gr4j-reel.mts","script":"scripts/validation/airgr-reference.R","start":"%s","warmupDays":365,"runStart":"%s","p":%s,"e":%s,"cases":[%s]}',
    as.character(packageVersion("airGR")), paste(R.version$major, R.version$minor, sep = "."), f$date[1], f$date[366], vec(P), vec(E), paste(js, collapse = ","))
  writeLines(hdr, fixture)
  cat("Extrait écrit :", fixture, "\n")
}
