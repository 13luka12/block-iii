This keystore signs the sideloaded Block III Android app. It is deliberately public (password `blockiii-public`)
so that every GitHub Actions build has the same signature: Android then installs new builds as updates and keeps
your data, instead of refusing and forcing an uninstall.

Trade-off: anyone could sign an APK that Android would accept as an update to this app. That only matters if you
install an APK from somewhere other than this repo's Releases page. To make it private: create a new keystore,
base64 it into a repository secret, and point app/build.gradle at it. Your installed app would need one
uninstall (back up first: More > Back up / share).
